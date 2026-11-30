// Verify a real synthetic capture through P1-P4, not just isolated fixtures.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),{pathToFileURL}=require("node:url");
const {chromium}=require("playwright");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {prepareDOM}=require("./prepare_dom.cjs");
const {preparePublication}=require("../../viewer/walkthrough/publish.cjs");
const {inspectPublication,finalizePublication,verifyPublication}=require("../../viewer/walkthrough/review.cjs");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const canaries=["P5_SYNTHETIC_METADATA_CANARY","Synthetic private canary"];
const approvedText=["Find an item","Search","Search listings","Travel carrier","Cat bed","A gently used dog carrier.","Back to listings"];
async function main(){
  const [input,work,output]=process.argv.slice(2);
  if(!input||!work||!output)throw Error("Usage: check_privacy_pipeline.cjs BUNDLE NEW_WORK_DIRECTORY NEW_PUBLICATION");
  fs.mkdirSync(work,{mode:0o700});
  const original=loadWalkthrough(input),originalJSON=fs.readFileSync(path.join(input,"walkthrough.json"));
  const derived=path.join(work,"derived"),candidate=path.join(work,"candidate");
  assert.ok(original.manifest.variants.every(v=>v.source.private_reference_extension===canaries[0]));
  const originalInput=original.manifest.variants[1].steps[1];
  assert.ok(original.assets[originalInput.evidence.file].markup.includes('value="carrier"'));
  prepareDOM(input,derived,{approvedText});
  const prepared=loadWalkthrough(derived);
  for(const [vi,v] of prepared.manifest.variants.entries()){
    for(const [si,s] of v.steps.entries()){
      const before=original.manifest.variants[vi].steps[si],a=prepared.assets[s.evidence.file];
      assert.equal(s.semantic_id,before.semantic_id);
      if(vi===0){
        assert.equal(s.evidence.sha256,before.evidence.sha256);
        assert.equal(a.data,original.assets[before.evidence.file].data);
        assert.equal(s.capture_privacy.policy,"required-mask-v1");
      }else{
        assert.equal(s.derivation.source_sha256,before.evidence.sha256);
        assert.equal(s.derivation.derived_sha256,hash(Buffer.from(a.markup)));
        assert.equal(s.evidence.sha256,s.derivation.derived_sha256);
        assert.ok(!a.markup.includes('value="carrier"'));
        if(si<2)assert.ok(a.markup.includes('value="[redacted]"'));
      }
    }
  }
  assert.deepEqual(fs.readFileSync(path.join(input,"walkthrough.json")),originalJSON);
  for(const v of original.manifest.variants)for(const s of v.steps)assert.equal(hash(fs.readFileSync(path.join(input,s.evidence.file))),s.evidence.sha256);
  preparePublication(derived,candidate);
  const review=inspectPublication(candidate),digest=review.digest;
  assert.equal(review.files.length,6);
  // CI verifies a synthetic candidate; this is not a human production approval.
  for(const f of review.files)for(const secret of canaries)assert.ok(!fs.readFileSync(path.join(candidate,f.file),"utf8").includes(secret),f.file);
  const meta=path.join(candidate,"publication.json"),saved=fs.readFileSync(meta);
  fs.appendFileSync(meta," ");
  assert.throws(()=>finalizePublication(candidate,output,digest),/digest mismatch/);
  assert.ok(!fs.existsSync(output));fs.writeFileSync(meta,saved);
  finalizePublication(candidate,output,digest);
  assert.equal(verifyPublication(output,digest),digest);
  for(const f of review.files)assert.deepEqual(fs.readFileSync(path.join(candidate,f.file)),fs.readFileSync(path.join(output,f.file)));
  for(const name of fs.readdirSync(output))for(const secret of canaries)assert.ok(!fs.readFileSync(path.join(output,name),"utf8").includes(secret),name);
  const html=fs.readFileSync(path.join(output,"player.html"),"utf8");
  const payload=JSON.parse(html.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/)[1]);
  for(const secret of canaries)assert.ok(!JSON.stringify(payload).includes(secret));
  for(const v of payload.manifest.variants)assert.ok(!Object.hasOwn(v.source,"private_reference_extension"));
  assert.deepEqual(payload.assets,JSON.parse(JSON.stringify(prepared.assets)));
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1100,height:900},reducedMotion:"reduce"});
    const external=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(output,"player.html")).href);
    for(const s of payload.manifest.variants[0].steps){
      assert.equal(s.capture_privacy.policy,"required-mask-v1");
      const result=await page.evaluate(async data=>{
        const image=new Image();image.src="data:image/png;base64,"+data;await image.decode();
        const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;
        const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        let leaked=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]===239&&pixels[i+1]===18&&pixels[i+2]===52)leaked++;
        return {leaked,center:[...ctx.getImageData(canvas.width-104,canvas.height-64,1,1).data]};
      },payload.assets[s.evidence.file].data);
      assert.deepEqual(result,{leaked:0,center:[34,68,102,255]});
    }
    await page.selectOption("#variant","desktop-dom");
    const frame=page.frameLocator("#media iframe");
    await frame.locator("input").waitFor();
    assert.equal(await frame.locator("input").inputValue(),"[redacted]");
    for(let i=0;i<4;i++){
      await page.locator("#counter").waitFor();
      assert.equal(await page.locator("#counter").textContent(),(i+1)+" / 4");
      if(i===1){await frame.locator("input").waitFor();assert.equal(await frame.locator("input").inputValue(),"[redacted]")}
      if(i===3){await frame.getByRole("heading",{name:"Travel carrier"}).waitFor();assert.ok((await frame.locator("body").textContent()).includes("A gently used dog carrier."))}
      else{await page.locator("#hotspot").waitFor({state:"visible"});await page.locator("#hotspot").click()}
    }
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  }finally{await browser.close()}
  // Verify against the independently retained in-process digest after playback.
  assert.equal(verifyPublication(output,digest),digest);
  console.log("P5 synthetic pipeline verified: 4 masked PNGs, 4 derived DOM checkpoints, 6 exact reviewed files, stale approval rejection, offline playback.");
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
