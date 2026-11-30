// Reference-only screenshot capture. Required masks must resolve before taking any screenshot.
const MASK_COLOR="#224466";
async function captureMasked(page,{requiredMasks}){
  if(!Array.isArray(requiredMasks)||requiredMasks.length<1||requiredMasks.length>32)throw Error("Required screenshot masks missing");
  const viewport=page.viewportSize();
  if(!viewport)throw Error("Explicit screenshot viewport required");
  const masks=[];
  for(const locator of requiredMasks){
    if(await locator.count()!==1||!await locator.isVisible())throw Error("Required screenshot mask missing or ambiguous");
    const box=await locator.boundingBox();
    if(!box||box.width<=0||box.height<=0||box.x<0||box.y<0||box.x+box.width>viewport.width||box.y+box.height>viewport.height)throw Error("Required screenshot mask outside viewport");
    masks.push(locator);
  }
  // No screenshot path: only the masked buffer is returned to the caller.
  return page.screenshot({animations:"disabled",scale:"css",mask:masks,maskColor:MASK_COLOR});
}
module.exports={captureMasked,MASK_COLOR};
