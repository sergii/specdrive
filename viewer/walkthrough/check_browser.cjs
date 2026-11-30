const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{pathToFileURL}=require("node:url");
const {chromium}=require("playwright"),{createFixture}=require("./fixture.cjs"),{buildWalkthrough}=require("./build.cjs");
(async()=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"walkthrough-browser-")));
  let browser;
  try{
    createFixture(root);const file=buildWalkthrough(root,path.join(root,"index.html"));
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage({viewport:{width:1100,height:900}});
    const network=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    page.on("pageerror",e=>errors.push(e.message));
    // Poll through the automation channel; waitForFunction uses eval under this browser version.
    async function waitFor(predicate){
      const end=Date.now()+10000;
      do {if(await page.evaluate(predicate))return;await new Promise(resolve=>setTimeout(resolve,50))}while(Date.now()<end);
      throw Error("Browser condition timed out: "+predicate.toString());
    }
    await page.goto(pathToFileURL(file).href);
    await waitFor(()=>!document.querySelector("#hotspot").hidden);
    assert.equal(await page.locator("#counter").textContent(),"1 / 2");
    assert.equal(await page.locator("#hotspot svg").getAttribute("data-lucide"),"mouse-pointer-click");
    assert.equal(await page.locator("#hotspot").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
    assert.equal(await page.locator("#hotspot svg").evaluate(el=>getComputedStyle(el).animationName),"action-pulse");
    await waitFor(()=>!document.querySelector("#hotspot-nav").hidden);
    assert.equal(await page.locator("#hotspot-counter").textContent(),"1 / 2");
    assert.equal(await page.locator("#hotspot-back").isDisabled(),true);
    await page.locator("#hotspot-next").click();
    assert.equal(await page.locator("#counter").textContent(),"2 / 2");
    await page.locator("#back").click();
    await waitFor(()=>!document.querySelector("#hotspot").hidden);
    await waitFor(()=>!document.querySelector("#context-tooltip").hidden);
    assert.equal(await page.locator("#tooltip-title").textContent(),"search");
    await page.evaluate(()=>{
      window.fadeSamples=[];
      window.fadeSampler=setInterval(()=>{const image=document.querySelector("#media img");if(image)window.fadeSamples.push({active:document.querySelector("#stage").dataset.transitioning==="true",opacity:Number(getComputedStyle(image).opacity)})},12);
    });
    await page.locator("#hotspot").click();
    await waitFor(()=>window.fadeSamples.some(s=>s.active&&s.opacity>.55&&s.opacity<1)&&!document.querySelector("#stage").dataset.transitioning);
    await page.evaluate(()=>clearInterval(window.fadeSampler));
    assert.equal(await page.locator("#counter").textContent(),"2 / 2");
    assert.equal(await page.locator("#context-tooltip").isHidden(),true);
    assert.equal(await page.locator("#hotspot-nav").isHidden(),true);
    await page.locator("#back").click();
    await waitFor(()=>!document.querySelector("#hotspot").hidden);
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await page.locator("#hotspot svg").evaluate(el=>getComputedStyle(el).animationName),"none");
    await page.locator("#hotspot").click();
    await waitFor(()=>document.querySelector("#media img")?.complete);
    assert.equal(await page.evaluate(()=>!!document.querySelector("#stage").dataset.transitioning),false);
    await page.locator("#back").click();
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.selectOption("#variant","mobile");
    await waitFor(()=>!document.querySelector("#hotspot").hidden&&document.querySelector("#counter").textContent==="2 / 3");
    assert.equal(await page.locator("#hotspot svg").getAttribute("data-lucide"),"text-cursor-input");
    assert.equal(await page.locator("#hotspot-counter").textContent(),"2 / 3");
    const frame=page.frameLocator("iframe");
    assert.equal(await frame.locator("input").inputValue(),"carrier");
    assert.equal(await frame.locator("script,img,[onclick]").count(),0);
    await waitFor(()=>!document.querySelector("#context-tooltip").hidden);
    assert.equal(await page.locator("#tooltip-description").textContent(),"Synthetic instruction");
    await page.setViewportSize({width:390,height:844});
    await waitFor(()=>{const f=document.querySelector("iframe"),a=f.getBoundingClientRect(),b=f.contentDocument.querySelector("input").getBoundingClientRect(),h=document.querySelector("#hotspot").getBoundingClientRect(),s=a.width/f.clientWidth;return Math.abs(a.left+(b.left+b.width/2)*s-h.left-h.width/2)<2&&Math.abs(a.top+(b.top+b.height/2)*s-h.top-h.height/2)<2});
    await page.locator("#hotspot").click();
    assert.equal(await page.locator("#counter").textContent(),"3 / 3");
    assert.equal(await page.locator("#evidence").textContent(),"No evidence supplied");
    await page.selectOption("#variant","desktop");
    assert.equal(await page.locator("#counter").textContent(),"2 / 2");
    await page.selectOption("#variant","mobile");
    await page.locator("#restart").click();
    await page.selectOption("#variant","desktop");
    assert.match(await page.locator("#notice").textContent(),/different workflow/);
    assert.equal(await page.locator("#counter").textContent(),"1 / 2");
    assert.equal(await page.evaluate(()=>window.__executed),undefined);
    assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
    console.log("Standalone browser verified: PNG, restricted DOM, variant correspondence, missing evidence, narrow host and no external requests.");
  }finally{if(browser)await browser.close();fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
