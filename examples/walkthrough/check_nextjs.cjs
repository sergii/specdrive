const assert=require("node:assert/strict"),{pathToFileURL}=require("node:url");
const {chromium}=require("playwright");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {buildWalkthrough}=require("../../viewer/walkthrough/build.cjs");
(async()=>{
  const [bundle,output]=process.argv.slice(2);
  const {manifest}=loadWalkthrough(bundle);
  assert.equal(manifest.variants.length,2);
  for(const v of manifest.variants){
    assert.equal(v.source.producer,"nextjs-playwright");
    assert.deepEqual(v.steps.map(s=>s.semantic_id),["find-search","enter-query","open-result","inspect-listing"]);
  }
  buildWalkthrough(bundle,output);
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1100,height:900},reducedMotion:"reduce"});
    const requests=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
    page.on("pageerror",e=>errors.push(e.message));
    async function waitFor(predicate,arg){
      const end=Date.now()+10000;
      do{if(await page.evaluate(predicate,arg))return;await new Promise(r=>setTimeout(r,50))}while(Date.now()<end);
      throw Error("Playback condition timed out: "+JSON.stringify(arg));
    }
    await page.goto(pathToFileURL(output).href);
    for(const mode of ["desktop-png","desktop-dom"]){
      await page.selectOption("#variant",mode);
      await page.locator("#restart").click();
      const dom=mode==="desktop-dom";
      for(let i=0;i<4;i++){
        await waitFor(({i,dom})=>{
          if(document.querySelector("#counter").textContent!==(i+1)+" / 4")return false;
          if(document.querySelector("#hotspot").hidden!==(i===3))return false;
          if(!dom){const image=document.querySelector("#media img");return image?.complete&&image.naturalWidth>0}
          const d=document.querySelector("#media iframe")?.contentDocument;
          if(!d?.body?.hasAttribute("inert"))return false;
          if(i===0)return d.querySelector('input[type="search"]')?.value==="";
          if(i===1)return d.querySelector('input[type="search"]')?.value==="carrier";
          if(i===2)return d.body.textContent.includes("Travel carrier")&&!d.body.textContent.includes("Cat bed");
          return d.querySelector("h1")?.textContent==="Travel carrier"&&d.body.textContent.includes("A gently used dog carrier.");
        },{i,dom});
        if(i<3)await page.locator("#hotspot").click();
      }
    }
    await page.selectOption("#variant","desktop-png");
    assert.equal(await page.locator("#counter").textContent(),"4 / 4");
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
    console.log("A3 verified real Next.js evidence: both renderers, four semantic steps, offline variant switching.");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
