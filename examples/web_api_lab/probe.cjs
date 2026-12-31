// Compare actual behavior, not just method availability. No runtime shims.
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const { JSDOM: JSDOM31 } = require("jsdom31");
const { chromium } = require("playwright");

async function probe(win) {
  const doc = win.document;
  const results = [];
  async function check(id, fn) {
    try {
      const actual = await fn();
      results.push({ id, status: actual.pass ? "pass" : "different", actual });
    } catch (error) {
      results.push({ id, status: "error", error: String(error) });
    }
  }
  const sleep = ms => new Promise(resolve => win.setTimeout(resolve, ms));
  await check("resize.lifecycle", () => {
    if (typeof win.ResizeObserver !== "function") return { pass: false, available: false };
    const observer = new win.ResizeObserver(() => {});
    const target = doc.createElement("div");
    doc.body.append(target);
    try {
      observer.observe(target);
      observer.unobserve(target);
      observer.disconnect();
      return { pass: true, available: true };
    } finally { target.remove(); }
  });
  await check("resize.delivery", async () => {
    if (typeof win.ResizeObserver !== "function") return { pass: false, available: false };
    const target = doc.createElement("div");
    target.style.cssText = "display:block;width:120px;height:40px";
    doc.body.append(target);
    const sizes = [];
    const observer = new win.ResizeObserver(entries => {
      for (const e of entries) sizes.push([e.contentRect.width, e.contentRect.height]);
    });
    const waitFor = async (width, height) => {
      for (let i = 0; i < 30; i++) {
        if (sizes.some(s => s[0] === width && s[1] === height)) return true;
        await sleep(20);
      }
      return false;
    };
    try {
      observer.observe(target);
      const initial = await waitFor(120, 40);
      target.style.width = "240px";
      const changed = await waitFor(240, 40);
      return { pass: initial && changed, initial, changed, sizes };
    } finally { observer.disconnect(); target.remove(); }
  });
  const form = doc.createElement("form");
  const tag = "probe-form-control";
  let control, internals, initError;
  try {
    win.customElements.define(tag, class extends win.HTMLElement {
      static formAssociated = true;
      constructor() { super(); this.internals = this.attachInternals(); }
    });
    control = doc.createElement(tag);
    control.setAttribute("name", "editor");
    form.append(control);
    doc.body.append(form);
    internals = control.internals;
  } catch (error) { initError = String(error); }
  await check("form.internals", () => ({
    pass: !!internals, available: !!internals, initError,
    methods: Object.fromEntries(["setValidity","setFormValue","checkValidity","reportValidity"].map(k => [k, typeof internals?.[k]]))
  }));
  await check("form.validity", () => {
    internals.setValidity({ valueMissing: true }, "Required");
    const invalid = internals.validity.valueMissing && !internals.validity.valid &&
      internals.validationMessage === "Required" && !internals.checkValidity();
    internals.setValidity({});
    const valid = internals.validity.valid && internals.validationMessage === "" && internals.checkValidity();
    return { pass: !!(invalid && valid), invalid, valid };
  });
  await check("form.invalid_event", () => {
    let count = 0;
    const handler = () => count++;
    control.addEventListener("invalid", handler);
    try {
      internals.setValidity({ customError: true }, "Invalid");
      const valid = form.checkValidity();
      return { pass: !valid && count === 1, valid, count };
    } finally { control.removeEventListener("invalid", handler); internals.setValidity({}); }
  });
  await check("form.data", () => {
    internals.setFormValue("hello");
    const value = new win.FormData(form).get("editor");
    internals.setFormValue(null);
    const removed = !new win.FormData(form).has("editor");
    return { pass: value === "hello" && removed, value, removed };
  });
  await check("form.submission", () => {
    let count = 0;
    const handler = e => { e.preventDefault(); count++; };
    form.addEventListener("submit", handler);
    try {
      internals.setValidity({ customError: true }, "Invalid");
      form.requestSubmit();
      const blocked = count === 0;
      internals.setValidity({});
      form.requestSubmit();
      return { pass: blocked && count === 1, blocked, count };
    } finally { form.removeEventListener("submit", handler); }
  });
  form.remove();
  async function css(id, rules, expected) {
    await check(id, () => {
      const style = doc.createElement("style");
      style.textContent = rules;
      const fixture = doc.createElement("section");
      fixture.id = "probe";
      fixture.innerHTML = '<button class="shown">Add a card</button><div class="wrapper"><button class="candidate">Add a card</button></div>';
      doc.head.append(style);
      doc.body.append(fixture);
      try {
        const buttons = Array.from(fixture.querySelectorAll("button"));
        const observed = buttons.map(node => {
          const chain = [];
          for (let n = node; n; n = n.parentElement) {
            const s = win.getComputedStyle(n);
            chain.push({ tag: n.tagName, display: s.display, visibility: s.visibility, contentVisibility: s.contentVisibility || "" });
          }
          return { className: node.className, chain, visible: !chain.some(s => s.display === "none" || ["hidden", "collapse"].includes(s.visibility)) };
        });
        const count = observed.filter(n => n.visible).length;
        return { pass: count === expected, count, expected, observed, viewport: [win.innerWidth, win.innerHeight] };
      } finally { fixture.remove(); style.remove(); }
    });
  }
  await css("css.display", "#probe .candidate { display:none; }", 1);
  await css("css.ancestor", "#probe .wrapper { display:none; }", 1);
  await css("css.media", "@media (min-width: 800px) { #probe .candidate { display:none; } }", 1);
  await css("css.nesting", "#probe { & .candidate { display:none; } }", 1);
  await css("css.layers", "@layer base, override; @layer override { #probe .candidate { display:none; } } @layer base { #probe .candidate { display:block; } }", 1);
  return results;
}

(async () => {
  const out = { schema: 1, node: process.version, engines: {} };
  const { Window } = await import("happy-dom");
  for (const [name, Ctor] of [["jsdom26", JSDOM], ["jsdom31", JSDOM31]]) {
    const dom = new Ctor("<!doctype html><html><head></head><body></body></html>", { url:"https://example.test", pretendToBeVisual:true, runScripts:"outside-only" });
    try { out.engines[name] = await probe(dom.window); } finally { dom.window.close(); }
  }
  const happy = new Window({ url: "https://example.test", width: 1280, height: 800, settings: { disableJavaScriptEvaluation:true, disableJavaScriptFileLoading:true, disableCSSFileLoading:true } });
  try { out.engines["happy-dom"] = await probe(happy); } finally { await happy.happyDOM.close(); }
  const browser = await chromium.launch({ headless:true });
  try {
    out.chromium_version = browser.version();
    const page = await browser.newPage({ viewport:{width:1280,height:800} });
    await page.setContent("<!doctype html><html><head></head><body></body></html>");
    out.engines.chromium = await page.evaluate(async source => {
      const fn = (0, eval)("(" + source + ")");
      return fn(window);
    }, probe.toString());
  } finally { await browser.close(); }
  fs.mkdirSync("web-api-results", {recursive:true});
  fs.writeFileSync("web-api-results/results.json", JSON.stringify(out,null,2)+"\n");
  const names = Object.keys(out.engines);
  const rows = ["| Contract | " + names.join(" | ") + " |","| --- | "+names.map(()=>"---").join(" | ")+" |"];
  for (const result of out.engines.chromium) {
    rows.push("| "+result.id+" | "+names.map(n=>out.engines[n].find(r=>r.id===result.id)?.status || "missing").join(" | ")+" |");
  }
  const markdown = "# Web API capability experiment\n\n"+rows.join("\n")+"\n\nNative DOM only. A candidate mismatch is evidence, not a passing compatibility claim. Chromium must pass every contract.\n";
  fs.writeFileSync("web-api-results/matrix.md",markdown);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  console.log(markdown);
  if (out.engines.chromium.some(r=>r.status!=="pass") || names.length!==4 || names.some(n=>out.engines[n].length!==12)) process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
