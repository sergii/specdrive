const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {buildWalkthrough}=require("../../viewer/walkthrough/build.cjs");
(async()=>{
  const [bundle,output,mode,commit]=process.argv.slice(2);
  const {manifest}=loadWalkthrough(bundle);
  assert.equal(manifest.variants.length,1);
  const v=manifest.variants[0],dom=mode==="dom";
  assert.equal(v.source.commit,commit);
  assert.equal(v.source.viewport_basis,dom?"reconstruction":"captured");
  assert.deepEqual(v.steps.map(s=>s.semantic_id),["find-search","enter-query","open-result","inspect-listing"]);
  assert.ok(v.steps.every(s=>s.evidence.kind===(dom?"dom_snapshot":"screenshot")));
  buildWalkthrough(bundle,output);
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1100,height:900},reducedMotion:"reduce"});
    const network=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    page.on("pageerror",e=>errors.push(e.message));
    async function waitFor(predicate,arg){
      const end=Date.now()+15000;
      do{if(await page.evaluate(predicate,arg))return;await new Promise(r=>setTimeout(r,50))}while(Date.now()<end);
      throw Error("Player condition timed out at "+JSON.stringify(arg));
    }
    await page.goto(pathToFileURL(output).href);
    for(let i=0;i<4;i++){
      await waitFor(({i,dom})=>{
        if(document.querySelector("#counter").textContent!==(i+1)+" / 4")return false;
        const h=document.querySelector("#hotspot");
        if(h.hidden!==(i===3))return false;
        if(!dom){const img=document.querySelector("#media img");return !!img?.complete&&img.naturalWidth>0}
        const doc=document.querySelector("#media iframe")?.contentDocument;
        if(!doc?.body?.hasAttribute("inert"))return false;
        if(i===0)return doc.querySelector('input[type="search"]')!==null;
        if(i===1)return doc.querySelector('input[type="search"]')?.value==="carrier"&&doc.querySelector('[data-walkthrough-key="target"]')?.textContent==="Search listings";
        if(i===2)return doc.body.textContent.includes("Travel carrier")&&!doc.body.textContent.includes("Cat bed");
        return doc.querySelector("h1")?.textContent==="Travel carrier"&&doc.body.textContent.includes("A gently used dog carrier.");
      },{i,dom});
      if(i<3){
        const delta=await page.evaluate(dom=>{
          const h=document.querySelector("#hotspot").getBoundingClientRect();
          if(dom){
            const f=document.querySelector("#media iframe"),a=f.getBoundingClientRect(),t=f.contentDocument.querySelector('[data-walkthrough-key="target"]').getBoundingClientRect(),s=a.width/f.clientWidth;
            return Math.max(Math.abs(a.left+(t.left+t.width/2)*s-h.left-h.width/2),Math.abs(a.top+(t.top+t.height/2)*s-h.top-h.height/2));
          }
          const step=JSON.parse(document.querySelector("#payload").textContent).manifest.variants[0].steps[Number(document.querySelector("#progress").value)-1];
          const a=document.querySelector("#media img").getBoundingClientRect();
          return Math.max(Math.abs(a.left+step.target.x*a.width-h.left-h.width/2),Math.abs(a.top+step.target.y*a.height-h.top-h.height/2));
        },dom);
        assert.ok(delta<2,"Hotspot drift "+delta);
        await page.locator("#hotspot").click();
      }
    }
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    console.log("A2 verified four real Ruby-test checkpoints in independent "+mode+" player");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
