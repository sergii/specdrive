import { chromium } from "playwright";
import { readFileSync } from "node:fs";

async function virtualTime(browser) {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  const policy = params => cdp.send("Emulation.setVirtualTimePolicy", params);
  const state = () => page.evaluate(() => ({ events: window.events, elapsed: performance.now() - window.start }));
  try {
    const paused = await policy({policy:"pause"});
    await page.evaluate(() => {
      window.start = performance.now();
      window.events = [];
      setTimeout(() => window.events.push("timer"), 40);
      requestAnimationFrame(() => window.events.push("frame"));
    });
    await new Promise(resolve => setTimeout(resolve, 125));
    const before = await state();
    let expired = false;
    cdp.once("Emulation.virtualTimeBudgetExpired", () => { expired = true; });
    await policy({policy:"advance", budget: 80});
    await new Promise(resolve => setTimeout(resolve, 100));
    const after = await state();
    return {paused, before, after, expired};
  } catch (error) { return {error:error.message}; }
  finally {await page.close();}
}

// A synthetic race: does the second frame happen before a 10 ms timer?
async function ordering(browser, fast) {
  const page = await browser.newPage();
  try {
    if (fast) await page.evaluate(readFileSync(new URL("frames.js", import.meta.url), "utf8"));
    const outcomes = {};
    for (let i = 0; i < 12; i++) {
      const result = await page.evaluate(() => new Promise(resolve => {
        const events = [];
        const mark = label => {
          events.push(label);
          if (events.length === 4) resolve(events.join(","));
        };
        const id = requestAnimationFrame(() => mark("cancelled"));
        cancelAnimationFrame(id);
        requestAnimationFrame(() => {
          mark("a");
          requestAnimationFrame(() => mark("nested"));
        });
        requestAnimationFrame(() => mark("b"));
        setTimeout(() => mark("timer"), 10);
      }));
      outcomes[result] = (outcomes[result] || 0) + 1;
    }
    return outcomes;
  } finally { await page.close(); }
}

for (const engine of ["chrome", "blood"]) {
  const browser = engine === "blood" ? await chromium.connectOverCDP("http://127.0.0.1:9222") :
    await chromium.launch({executablePath:process.env.CHROME_BIN, args:["--disable-dev-shm-usage"]});
  try {
    console.log(JSON.stringify({engine, version:browser.version(), virtual:await virtualTime(browser)}));
    for (const fast of [false, true]) {
      console.log(JSON.stringify({engine, fast, ordering:await ordering(browser, fast)}));
    }
  } finally { await browser.close(); }
}
