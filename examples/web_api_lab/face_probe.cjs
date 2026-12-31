// Same limited FACE behavior on Chromium and patched jsdom. No SpecDrive runtime changes.
const fs = require("node:fs");
const { chromium } = require("playwright");
const { JSDOM } = require("jsdom");
const { JSDOM: JSDOM31 } = require("jsdom31");
const { installFormInternalsPrototype } = require("./element_internals_prototype.cjs");

async function contracts(win) {
  const doc = win.document, results = [];
  win.customElements.define("face-probe", class extends win.HTMLElement {
    static formAssociated = true;
    constructor() { super(); this.internals = this.attachInternals(); }
  });
  async function check(id, fn) {
    const form = doc.createElement("form");
    form.innerHTML = '<input name="before" value="A"><face-probe name="editor"></face-probe><input name="after" value="B"><button type="submit">Submit</button>';
    doc.body.append(form);
    const host = form.querySelector("face-probe"), internals = host.internals;
    try {
      const actual = await fn({ form, host, internals, button: form.querySelector("button") });
      results.push({ id, status: actual.pass ? "pass" : "different", actual });
    } catch (error) {
      results.push({ id, status: "error", error: String(error) });
    } finally { form.remove(); }
  }
  await check("form.owner", ({form, internals}) => ({pass: internals.form === form}));
  await check("form.validity", ({internals}) => {
    internals.setValidity({valueMissing:true}, "Required");
    const invalid = internals.validity.valueMissing && !internals.validity.valid &&
      !internals.validity.customError && internals.validationMessage === "Required" && !internals.checkValidity();
    internals.setValidity({});
    return {pass: invalid && internals.validity.valid && internals.validationMessage === "" && internals.checkValidity()};
  });
  await check("form.invalid_message_required", ({internals}) => {
    let name;
    try { internals.setValidity({customError:true}); } catch(error) { name = error.name; }
    return {pass:name === "TypeError", name};
  });
  await check("form.invalid_event", ({form, host, internals}) => {
    let count = 0;
    host.addEventListener("invalid", () => count++);
    internals.setValidity({customError:true}, "Invalid");
    const valid = form.checkValidity();
    return {pass:!valid && count === 1, valid, count};
  });
  await check("form.data", ({form, internals}) => {
    internals.setFormValue("hello\nworld");
    const entries = Array.from(new win.FormData(form));
    internals.setFormValue(null);
    const removed = !new win.FormData(form).has("editor");
    return {pass:JSON.stringify(entries) === JSON.stringify([["before","A"],["editor","hello\nworld"],["after","B"]]) && removed, entries, removed};
  });
  await check("form.shared_name", ({form, host, internals}) => {
    host.name = "before";
    host.setAttribute("name", "before");
    internals.setFormValue("B");
    const entries = new win.FormData(form).getAll("before");
    return {pass:JSON.stringify(entries) === '["A","B"]', entries};
  });
  await check("form.request_submit", ({form, internals}) => {
    let count = 0;
    form.addEventListener("submit", e => { e.preventDefault(); count++; });
    internals.setValidity({customError:true}, "Invalid");
    form.requestSubmit();
    const blocked = count === 0;
    internals.setValidity({});
    form.requestSubmit();
    return {pass:blocked && count === 1, blocked, count};
  });
  await check("form.click_submit", ({form, internals, button}) => {
    let count = 0;
    form.addEventListener("submit", e => { e.preventDefault(); count++; });
    internals.setValidity({customError:true}, "Invalid");
    button.click();
    const blocked = count === 0;
    internals.setValidity({});
    button.click();
    return {pass:blocked && count === 1, blocked, count};
  });
  await check("form.disabled", ({form, host, internals}) => {
    internals.setFormValue("hello");
    internals.setValidity({customError:true}, "Invalid");
    host.setAttribute("disabled", "");
    const omitted = !new win.FormData(form).has("editor"), valid = form.checkValidity();
    host.removeAttribute("disabled");
    const restored = !form.checkValidity() && new win.FormData(form).get("editor") === "hello";
    return {pass:omitted && valid && restored, omitted, valid, restored};
  });
  await check("form.removal", ({form, host, internals}) => {
    internals.setFormValue("hello");
    internals.setValidity({customError:true}, "Invalid");
    host.remove();
    const removed = !new win.FormData(form).has("editor") && form.checkValidity();
    return {pass:removed, removed};
  });
  await check("form.external_owner", ({form, host, internals}) => {
    form.id = "external-form";
    host.setAttribute("form", form.id);
    doc.body.append(host);
    try {
      internals.setFormValue("outside");
      return {pass:internals.form === form && new win.FormData(form).get("editor") === "outside"};
    } finally {host.remove();}
  });
  await check("form.native_invalid", ({form, internals, button}) => {
    let count = 0;
    form.addEventListener("submit", e => {e.preventDefault(); count++;});
    internals.setValidity({});
    form.querySelector("input").value = "";
    form.querySelector("input").required = true;
    button.click();
    return {pass:count === 0, count};
  });
  return results;
}
(async () => {
  const out = {};
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><html><body></body></html>");
    out.chromium = await page.evaluate(source => (0,eval)("("+source+")")(window), contracts.toString());
  } finally { await browser.close(); }
  for (const [name,Ctor] of [["jsdom26-prototype",JSDOM],["jsdom31-prototype",JSDOM31]]) {
    const dom = new Ctor("<!doctype html><html><body></body></html>", {url:"https://example.test",runScripts:"outside-only"});
    let dispose;
    try { dispose = installFormInternalsPrototype(dom.window); out[name] = await contracts(dom.window); }
    finally { dispose?.(); dom.window.close(); }
  }
  fs.mkdirSync("web-api-results", {recursive:true});
  fs.writeFileSync("web-api-results/face-prototype.json", JSON.stringify(out,null,2)+"\n");
  const names=Object.keys(out);
  const md=["## FACE proxy prototype","", "| Contract | "+names.join(" | ")+" |",
    "| --- | "+names.map(()=>"---").join(" | ")+" |",
    ...out.chromium.map(r=>"| "+r.id+" | "+names.map(n=>out[n].find(x=>x.id===r.id)?.status??"missing").join(" | ")+" |"),
    "", "Experimental limited proxy model; not production runtime or full FACE conformance.",""].join("\n");
  fs.writeFileSync("web-api-results/face-prototype.md",md);
  if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
  console.log(md);
  if(names.length!==3 || names.some(n=>out[n].length!==12 || out[n].some(r=>r.status!=="pass"))) process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
