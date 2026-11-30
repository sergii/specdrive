// Isolate external CSS loading from selector/cascade support.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { JSDOM, VirtualConsole } = require("jsdom31");
const { chromium } = require("playwright");
const { prepareAssets } = require("../../runtime/assets.cjs");
const css = fs.readFileSync(path.join(__dirname,"fizzy_visibility.css"),"utf8");
const body = '<turbo-frame id="cards_container"><div class="board-tools card" id="top"><form><button>Add a card</button></form></div><section class="cards"><div data-bridge-disabled="true"><div class="board-tools card" id="column"><form><button>Add a card</button></form></div></div></section></turbo-frame>';
const external = '<!doctype html><html><head><link rel="stylesheet" href="/assets/app.css"></head><body>'+body+'</body></html>';
const inline = external.replace('<link rel="stylesheet" href="/assets/app.css">',"<style>"+css+"</style>");
const origin = "http://example.test";

function snapshot(win) {
  const doc = win.document;
  const rows = Array.from(doc.querySelectorAll("button")).filter(n=>n.textContent.trim()==="Add a card").map(node=>{
    const chain=[];
    for(let n=node;n;n=n.parentElement){
      const s=win.getComputedStyle(n);
      chain.push({tag:n.tagName,id:n.id,classes:n.className,display:s.display,visibility:s.visibility});
    }
    const logicalVisible = !chain.some(n=>n.display==="none"||["hidden","collapse"].includes(n.visibility));
    return {id:node.closest(".board-tools").id,logicalVisible,chain,rectCount:node.getClientRects().length};
  });
  return {viewport:[win.innerWidth,win.innerHeight],styleSheets:doc.styleSheets.length,rows,
    visible:rows.filter(n=>n.logicalVisible).map(n=>n.id)};
}

// Lab-only prototype: prefetch a single ordinary same-origin stylesheet
// through the same response shape as prepareAssets, preserving its position.
// Reject unmodeled attributes/imports rather than silently flattening CSS.
async function inlineExternalStylesheet(html,url,request){
  const parsed = new JSDOM(html,{url,virtualConsole:new VirtualConsole()});
  try{
    const doc=parsed.window.document;
    for(const link of doc.querySelectorAll('link[rel="stylesheet"]')){
      if(Array.from(link.attributes).some(a=>!["rel","href"].includes(a.name))) throw new Error("Unsupported stylesheet attributes");
      const target=new URL(link.getAttribute("href"),url);
      if(target.origin!==new URL(url).origin||target.username||target.password) throw new Error("External CSS origin");
      const reply=await request(target.href);
      if(reply.status!==200||reply.url!==target.href||!/^text\/css(?:;|$)/i.test(reply.headers["content-type"]||"")) throw new Error("Invalid CSS response");
      if(Buffer.byteLength(reply.body)>1024*1024||/@import\b|<\/style\b/i.test(reply.body)) throw new Error("Unsupported stylesheet content");
      const style=doc.createElement("style");
      style.textContent=reply.body;
      link.replaceWith(style);
    }
    return parsed.serialize();
  }finally{parsed.window.close();}
}

(async()=>{
  const requestLog=[];
  const request=async url=>{
    requestLog.push(url);
    if(url!==origin+"/assets/app.css") throw new Error("Unexpected request "+url);
    return {status:200,url,headers:{"content-type":"text/css"},body:css};
  };
  const out={schema:1,fixture:"Fizzy nested @layer/@media visibility",modes:{}};
  const server=http.createServer((req,res)=>{
    if(req.url==="/assets/app.css"){res.writeHead(200,{"content-type":"text/css"});res.end(css);}
    else if(req.url==="/"){res.writeHead(200,{"content-type":"text/html"});res.end(external);}
    else{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    for(const [label,width] of [["desktop",1200],["mobile",390]]){
      const page=await browser.newPage({viewport:{width,height:1000}});
      try{
        await page.goto("http://127.0.0.1:"+server.address().port+"/",{waitUntil:"load"});
        out.modes["chromium-"+label]=await page.evaluate(source=>(0,eval)("("+source+")")(window),snapshot.toString());
      }finally{await page.close();}
    }
  }finally{
    try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}
  }
  const prepared=await prepareAssets(external,origin+"/",request,"strict",null,JSDOM,VirtualConsole);
  const withoutRequests=requestLog.length;
  const prototype=await inlineExternalStylesheet(external,origin+"/",request);
  out.requests={existing:withoutRequests,prototype:requestLog.length-withoutRequests};
  for(const [label,html] of [["existing-loader",prepared.html],["inline-css",inline],["css-loading-prototype",prototype]]){
    for(const [profile,width] of [["desktop",1200],["mobile",390]]){
      const errors=[];
      const console=new VirtualConsole();
      console.on("jsdomError",e=>errors.push(String(e.message)));
      const dom=new JSDOM(html,{url:origin+"/",virtualConsole:console,pretendToBeVisual:true,
        beforeParse(win){Object.defineProperty(win,"innerWidth",{configurable:true,value:width});Object.defineProperty(win,"innerHeight",{configurable:true,value:1000});}});
      try{out.modes[label+"-"+profile]={...snapshot(dom.window),errors};}
      finally{dom.window.close();}
    }
  }
  fs.mkdirSync("web-api-results",{recursive:true});
  fs.writeFileSync("web-api-results/fizzy-visibility.json",JSON.stringify(out,null,2)+"\n");
  const rows=["| Configuration | Viewport | Loaded sheets | Visible buttons |","| --- | --- | ---: | --- |"];
  for(const [label,result] of Object.entries(out.modes))rows.push("| "+label+" | "+result.viewport.join("x")+" | "+result.styleSheets+" | "+(result.visible.join(", ")||"none")+" |");
  const md="## CSS asset loading experiment\n\n"+rows.join("\n")+"\n\nExisting loader CSS requests: "+out.requests.existing+". Prototype CSS requests: "+out.requests.prototype+".\n";
  fs.writeFileSync("web-api-results/fizzy-visibility.md",md);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
  process.stdout.write(md);
  // Reference sanity + completeness. Candidate discrepancies remain explicit evidence.
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(Object.keys(out.modes).length!==8||!eq(out.modes["chromium-desktop"].visible,["column"])||
     !eq(out.modes["chromium-mobile"].visible,["top"])||Object.values(out.modes).some(r=>r.rows.length!==2)||
     out.requests.existing!==0||out.requests.prototype!==1)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
