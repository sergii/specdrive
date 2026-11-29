// Verify generated HTML in a local static host; compile MDX without a documentation platform.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http"),{pathToFileURL}=require("node:url");
const {chromium}=require("playwright"),{createFixture}=require("./fixture.cjs"),{publishWalkthrough}=require("./publish.cjs");
(async()=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"publish-browser-")));
  let server,browser;
  try{
    const input=path.join(root,"input"),output=path.join(root,"site");
    createFixture(input);publishWalkthrough(input,output,{approved:true});
    const {compile}=await import(pathToFileURL(require.resolve("@mdx-js/mdx")).href);
    const compiled=String(await compile(fs.readFileSync(path.join(output,"guide.mdx"),"utf8")));
    assert.ok(compiled.includes("iframe")&&compiled.includes("./player.html"));
    server=http.createServer((req,res)=>{
      const name={"/":"index.html","/index.html":"index.html","/player.html":"player.html"}[req.url];
      if(!name){res.writeHead(404).end();return}
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(fs.readFileSync(path.join(output,name)));
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const origin="http://127.0.0.1:"+server.address().port;
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage({viewport:{width:1200,height:1000},reducedMotion:"reduce"});
    const external=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+"/"))external.push(r.url())});
    page.on("pageerror",e=>errors.push(e.message));
    for(const width of [1200,390]){
      await page.setViewportSize({width,height:1000});
      await page.goto(origin+"/");
      const player=page.frameLocator("main > iframe");
      await player.locator("#hotspot").waitFor({state:"visible"});
      assert.equal(await player.locator("#counter").textContent(),"1 / 2");
      await player.locator("#variant").selectOption("mobile");
      await player.locator("#hotspot").waitFor({state:"visible"});
      assert.equal(await player.locator("#counter").textContent(),"2 / 3");
      await player.locator("#hotspot").click();
      assert.equal(await player.locator("#counter").textContent(),"3 / 3");
      assert.equal(await player.locator("#evidence").textContent(),"No evidence supplied");
      const bounds=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll("main *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>e.tagName).slice(0,10)}));
      assert.ok(bounds.scrollWidth<=bounds.width,JSON.stringify(bounds));
    }
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    console.log("W8 verified static HTML embed on desktop/mobile host, semantic variant navigation, MDX compilation and no external requests.");
  }finally{
    if(browser)await browser.close();
    if(server)await new Promise(resolve=>server.close(resolve));
    fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
