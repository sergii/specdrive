const {test,expect}=require("@playwright/test");
const {captureMasked}=require("./capture_masked.cjs");
test("required screenshot mask removes synthetic canary pixels before serialization",async({page})=>{
  await page.setContent('<body style="margin:0;background:#fff"><div data-private style="position:absolute;left:40px;top:50px;width:160px;height:100px;background:#ef1234"></div><div style="position:absolute;left:240px;top:50px;width:80px;height:80px;background:#12ef34"></div></body>');
  const bytes=await captureMasked(page,{requiredMasks:[page.locator("[data-private]")]});
  // Decode the returned PNG in Chromium; no unmasked screenshot is produced.
  const result=await page.evaluate(async base64=>{
    const image=await createImageBitmap(await (await fetch("data:image/png;base64,"+base64)).blob());
    const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
    const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
    let leaked=0,masked=0,publicPixels=0;
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
      const i=(y*canvas.width+x)*4,r=data[i],g=data[i+1],b=data[i+2];
      if(r===239&&g===18&&b===52)leaked++;
      if(x>=40&&x<200&&y>=50&&y<150&&r===34&&g===68&&b===102)masked++;
      if(x>=240&&x<320&&y>=50&&y<130&&r===18&&g===239&&b===52)publicPixels++;
    }
    image.close();return {leaked,masked,publicPixels};
  },bytes.toString("base64"));
  expect(result).toEqual({leaked:0,masked:16000,publicPixels:6400});
});
test("missing, ambiguous, hidden and offscreen required masks fail before screenshot",async({page})=>{
  await page.setContent('<div class="duplicate">a</div><div class="duplicate">b</div><div hidden id="hidden">hidden</div><div id="off" style="position:absolute;left:20000px;top:0">off</div>');
  for(const selector of ["#missing",".duplicate","#hidden","#off"]){
    await expect(captureMasked(page,{requiredMasks:[page.locator(selector)]})).rejects.toThrow(/Required screenshot mask/);
  }
  await expect(captureMasked(page,{requiredMasks:[]})).rejects.toThrow(/Required screenshot masks/);
});
