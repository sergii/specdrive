const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {capture,compare,pixelBounds}=require('../lib/domstride/documentation/visual-evidence.cjs');
const provenance={scenario:'table',checkpoint:'final',fixture:'synthetic-v1',environment:'chromium-en',attempt:'before',revision:'a'.repeat(40)};
const targets={start:'#start',end:'#end',clock:'#clock',comment:'#comment',clip:'#clip'};
const html=after=>`<style>body{margin:0;height:1200px}table{position:absolute;top:280px;left:20px;border-collapse:collapse}td{width:90px;height:30px;background:#eee;border:1px solid #aaa}#mask{position:absolute;top:350px;left:100px;width:80px;height:20px;background:#f00}#clip{position:absolute;left:-10px;top:265px;width:30px;height:12px}</style><table><tr>${after?'<td id="clock">Clock time</td><td id="comment">Comment</td>':'<td id="start">Start</td><td id="end">End</td>'}</tr></table><div id="mask">SYNTHETIC</div><div id="clip"></div>`;
test('pixel bounds clip and reject offscreen targets',()=>{
  assert.deepEqual(pixelBounds({status:'measured',x:-1.2,y:1.2,width:4,height:4},{width:10,height:10},{width:30,height:30}),{status:'measured',x:0,y:3,width:9,height:13,clipped:true});
  assert.deepEqual(pixelBounds({status:'measured',x:20,y:0,width:3,height:3},{width:10,height:10},{width:20,height:20}),{status:'offscreen'});
});
test('explicit synthetic and live browser gates',async()=>{
  await assert.rejects(capture(null,{}),/SYNTHETIC_ONLY/);
  await assert.rejects(capture({}, {synthetic:true}),/UNSUPPORTED_LIVE_BROWSER/);
});
test('live Chromium DPR 1/2/3, measured targets, masking, pairing, integrity',async()=>{
  const {chromium}=require(process.env.SPECDRIVE_TEST_PLAYWRIGHT||'playwright');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'visual-evidence-'));
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(html(req.url==='/after'));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.SPECDRIVE_TEST_CHROME||undefined,headless:true});
  try{
    for(const dpr of [1,2,3]){
      const context=await browser.newContext({viewport:{width:400,height:300},deviceScaleFactor:dpr});
      const page=await context.newPage();
      const dirs=['before','after','comparison','missing','unstable'].map(s=>path.join(root,s+dpr));
      const opts={synthetic:true,provenance,targets,requiredMasks:['#mask']};
      if(process.env.SPECDRIVE_TEST_IN_MEMORY==='1')await page.setContent(html(false));else await page.goto(url+'/before');await page.evaluate(()=>scrollTo(0,250));
      const a=await capture(page,{...opts,directory:dirs[0]});
      assert.equal(a.image.width,400*dpr);assert.equal(a.image.height,300*dpr);
      const measured=await page.locator('#start').boundingBox();
      assert.equal(a.targets.start.x,Math.floor(measured.x*dpr));assert.equal(a.targets.start.y,Math.floor(measured.y*dpr));
      const png=await fs.readFile(path.join(dirs[0],'capture.png'));
      const masked=await page.evaluate(async ({png,dpr})=>{
        const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
        const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(120*dpr,110*dpr,1,1).data);
      },{png:png.toString('base64'),dpr});
      assert.deepEqual(masked,[34,68,102,255]);
      assert.equal(a.targets.clock.status,'absent');assert.equal(a.targets.clip.clipped,true);
      await assert.rejects(capture(page,{...opts,directory:dirs[0]}),/EEXIST/);
      await assert.rejects(capture(page,{...opts,directory:dirs[3],requiredMasks:['#missing']}),/MASK_UNAVAILABLE/);
      await assert.rejects(fs.stat(dirs[3]),/ENOENT/);
      const unstable={evaluate:page.evaluate.bind(page),locator:page.locator.bind(page),viewportSize:page.viewportSize.bind(page),screenshot:async o=>{const bytes=await page.screenshot(o);await page.evaluate(()=>document.querySelector('#start').style.width='190px');return bytes;}};
      await assert.rejects(capture(unstable,{...opts,directory:dirs[4]}),/UNSTABLE_CAPTURE/);
      if(process.env.SPECDRIVE_TEST_IN_MEMORY==='1')await page.setContent(html(true));else await page.goto(url+'/after');await page.evaluate(()=>scrollTo(0,250));
      const b=await capture(page,{...opts,directory:dirs[1],provenance:{...provenance,attempt:'after',revision:'b'.repeat(40)}});
      assert.equal(b.targets.start.status,'absent');assert.equal(b.targets.clock.status,'measured');
      const args={before:dirs[0],after:dirs[1],directory:dirs[2],removed:['start','end'],added:['clock','comment']};
      await assert.rejects(compare({...args,removed:['clock']}),/REMOVAL_NOT_OBSERVED/);
      await compare(args);
      assert.deepEqual(await fs.readFile(path.join(dirs[0],'capture.png')),await fs.readFile(path.join(dirs[2],'before.png')));
      assert.match(await fs.readFile(path.join(dirs[2],'before.annotated.svg'),'utf8'),/<rect x=/);
      const original=await fs.readFile(path.join(dirs[1],'capture.png'));original[original.length-1]^=1;await fs.writeFile(path.join(dirs[1],'capture.png'),original);
      await assert.rejects(compare(args),/IMAGE_INTEGRITY/);
      await context.close();
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));await fs.rm(root,{recursive:true,force:true});}
});
