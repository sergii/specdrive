const {test,expect}=require("@playwright/test");
const path=require("node:path");
const {captureMasked}=require("./capture_masked.cjs");
const {writeWalkthrough}=require("../../../../adapters/protocol/write_walkthrough.cjs");
test("find a listing and produce independent evidence",async({page})=>{
  const screenshots=[],snapshots=[],viewport=page.viewportSize();
  async function capture(semantic_id,title,description,action,target){
    if(target)await target.scrollIntoViewIfNeeded();
    const box=target?await target.boundingBox():null;
    if(target&&!box)throw Error("Missing target geometry");
    const point=box?{kind:"point",x:(box.x+box.width/2)/viewport.width,y:(box.y+box.height/2)/viewport.height}:undefined;
    const common={id:String(screenshots.length+1),semantic_id,title,description,action};
    screenshots.push({...common,kind:"screenshot",bytes:await captureMasked(page,{requiredMasks:[page.locator("[data-walkthrough-private]")]}),capture_privacy:{policy:"required-mask-v1"},...(point?{target:point}:{})});
    const marker=target?await target.elementHandle():null;
    const markup=await page.evaluate(marked=>{
      // Explicit synthetic reference scope, copy only inert structural elements.
      const allowed=new Set(["main","h1","p","label","input","button","section","article"]);
      function copy(node){
        if(node.nodeType===3)return document.createTextNode(node.textContent);
        if(node.nodeType!==1||!allowed.has(node.localName)||node.hasAttribute("data-walkthrough-private"))return null;
        const e=document.createElement(node.localName);
        if(node===marked)e.setAttribute("data-walkthrough-key","target");
        if(node.localName==="input"){e.type="search";e.setAttribute("value",node.value)}
        if(node.localName==="button")e.type="button";
        for(const child of node.childNodes){const c=copy(child);if(c)e.append(c)}
        return e;
      }
      return copy(document.querySelector("main")).outerHTML;
    },marker);
    if(marker)await marker.dispose();
    snapshots.push({...common,kind:"dom_snapshot",bytes:Buffer.from(markup),...(target?{target:{kind:"marker",key:"target"}}:{})});
  }
  await page.goto("/");
  await expect(page.getByRole("searchbox")).toBeEnabled();
  await capture("find-search","Find an item","Enter carrier in Search.","fill",page.getByRole("searchbox"));
  await page.getByRole("searchbox").fill("carrier");
  await capture("enter-query","Search the marketplace","Click Search listings.","click",page.getByRole("button",{name:"Search listings"}));
  await page.getByRole("button",{name:"Search listings"}).click();
  await expect(page.getByRole("button",{name:"Travel carrier"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Cat bed"})).toHaveCount(0);
  await capture("open-result","View the matching result","Open Travel carrier.","click",page.getByRole("button",{name:"Travel carrier"}));
  await page.getByRole("button",{name:"Travel carrier"}).click();
  await expect(page.getByRole("heading",{name:"Travel carrier"})).toBeVisible();
  await expect(page.getByText("A gently used dog carrier.")).toBeVisible();
  await capture("inspect-listing","Inspect the listing","Read the item description.","other");
  const source={private_reference_extension:"P5_SYNTHETIC_METADATA_CANARY",producer:"nextjs-playwright",run_id:process.env.WALKTHROUGH_RUN_ID||"local-reference",...(process.env.GITHUB_SHA?{commit:process.env.GITHUB_SHA}:{})};
  const variants=[{id:"desktop-png",application:"desktop",viewport,source:{...source,viewport_basis:"captured"},steps:screenshots},{id:"desktop-dom",application:"desktop",viewport,source:{...source,viewport_basis:"reconstruction"},steps:snapshots}];
  if(!process.env.WALKTHROUGH_OUTPUT)throw Error("WALKTHROUGH_OUTPUT required");
  writeWalkthrough(path.resolve(process.env.WALKTHROUGH_OUTPUT),{guide_id:"find-a-listing",title:"Next.js reference: Find a listing",variants});
});
