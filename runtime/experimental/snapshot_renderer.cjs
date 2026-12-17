async function renderSnapshot(full, { window, pageState, pending, rackRequest }) {
  if (!window || pageState?.screenshotProfile !== "snapshot-chromium") throw new Error("UNSUPPORTED_SNAPSHOT_SCREENSHOT");
  if (pending.size || pageState.fetches) throw new Error("UNSUPPORTED_SCREENSHOT_CONCURRENT_REQUEST");
  const executablePath = process.env.SPECDRIVE_SCREENSHOT_CHROME;
  if (!executablePath || !require("node:path").isAbsolute(executablePath)) throw new Error("UNSUPPORTED_SCREENSHOT_CHROME");
  const { chromium } = require("playwright");
  // Parse serialized markup into an inert document. Cloning live custom
  // elements can invoke their constructors and contaminate the tested page.
  const doc = new window.DOMParser().parseFromString(window.document.documentElement.outerHTML, "text/html");
  for (const el of doc.querySelectorAll("script,iframe,frame,object,embed,base,meta[http-equiv],link:not([rel=stylesheet])")) el.remove();
  for (const el of doc.querySelectorAll("*")) {
    for (const attr of Array.from(el.attributes)) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
  }
  for (const input of doc.querySelectorAll('input[type="password"]')) input.removeAttribute("value");
  const base = doc.createElement("base");
  base.href = window.location.href;
  doc.head.prepend(base);
  const csp = doc.createElement("meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content = "default-src 'none'; style-src 'unsafe-inline' http://example.test; img-src data:; base-uri http://example.test; form-action 'none'";
  doc.head.prepend(csp);
  const html = "<!doctype html>" + doc.documentElement.outerHTML;
  if (Buffer.byteLength(html) > 8 * 1024 * 1024) throw new Error("Snapshot HTML limit exceeded");
  const browser = await chromium.launch({executablePath, headless:true, timeout:5000});
  let stylesheetCount = 0, stylesheetBytes = 0, missingStylesheets = 0;
  try {
    const context = await browser.newContext({javaScriptEnabled:false, serviceWorkers:"block", viewport:{width:1400,height:1400}});
    await context.route("**/*", async route => {
      const request = route.request();
      const target = new URL(request.url());
      if (request.resourceType() !== "stylesheet" || target.origin !== "http://example.test" || request.method() !== "GET" || ++stylesheetCount > 64) {
        await route.abort(); return;
      }
      try {
        const reply = await rackRequest(target.href, "GET");
        const mime = Object.entries(reply.headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] || "";
        if (reply.status !== 200 || reply.url !== target.href || !/^text\/css(?:;|$)/i.test(mime)) throw new Error("Unsupported stylesheet response");
        stylesheetBytes += Buffer.byteLength(reply.body);
        if (stylesheetBytes > 8 * 1024 * 1024) throw new Error("Stylesheet limit");
        await route.fulfill({status:200,contentType:"text/css",body:reply.body,headers:{"access-control-allow-origin":"*"}});
      } catch {
        missingStylesheets++;
        await route.abort();
      }
    });
    const page = await context.newPage();
    await page.setContent(html,{waitUntil:"load",timeout:5000});
    const png = await page.screenshot({fullPage:full,timeout:5000,animations:"disabled"});
    if (png.length > 8 * 1024 * 1024) throw new Error("Snapshot PNG limit exceeded");
    return {png:png.toString("base64"),kind:"detached-dom-snapshot",renderer:"chromium",scripts:false,network:"rack stylesheets only",viewport:{width:1400,height:1400},stylesheet_requests:stylesheetCount,missing_stylesheets:missingStylesheets,limitations:["Not a screenshot of a live application browser","External images and fonts blocked","Serialized DOM, not all live properties"]};
  } finally {
    await browser.close();
  }
}

module.exports = { renderSnapshot };
