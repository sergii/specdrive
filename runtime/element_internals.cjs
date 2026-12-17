// Experimental opt-in FACE subset. Not full browser semantics.
// Native input proxies supply actual jsdom validation and form serialization.
function installFormInternalsPrototype(win) {
  const doc = win.document;
  const nativeAttach = win.HTMLElement.prototype.attachInternals;
  if (typeof nativeAttach !== "function" || typeof win.ElementInternals?.prototype.setFormValue === "function") {
    throw new Error("Unsupported or already native ElementInternals implementation");
  }
  const flags = ["valueMissing", "typeMismatch", "patternMismatch", "tooLong", "tooShort",
    "rangeUnderflow", "rangeOverflow", "stepMismatch", "badInput", "customError"];
  const records = new Set();
  const error = (message, name) => new win.DOMException(message, name);
  const owner = host => {
    if (host.hasAttribute("form")) {
      const target = doc.getElementById(host.getAttribute("form"));
      return target instanceof win.HTMLFormElement ? target : null;
    }
    return host.closest("form");
  };
  function setAttr(node, name, value) {
    if (value === null) {
      if (node.hasAttribute(name)) node.removeAttribute(name);
    } else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  function sync(r) {
    const { host, value, guard } = r;
    if (!owner(host) || !host.parentNode) {
      value.remove();
      guard.remove();
      return;
    }
    const formId = host.getAttribute("form");
    for (const proxy of [value, guard]) {
      setAttr(proxy, "form", formId);
      const disabled = host.hasAttribute("disabled");
      if (proxy.disabled !== disabled) proxy.disabled = disabled;
    }
    guard.readOnly = host.hasAttribute("readonly");
    const name = host.getAttribute("name");
    setAttr(value, "name", r.submission !== null && name ? name : null);
    if (value.value !== (r.submission ?? "")) value.value = r.submission ?? "";
    const message = r.validity.valid ? "" : r.message;
    if (guard.validationMessage !== message && !guard.disabled) guard.setCustomValidity(message);
    // Always clear/set validity even while disabled (it may become enabled again).
    if (r.appliedMessage !== message) {
      guard.setCustomValidity(message);
      r.appliedMessage = message;
    }
    if (host.nextSibling !== value) host.after(value);
    if (value.nextSibling !== guard) value.after(guard);
  }
  const syncAll = () => { for (const r of records) sync(r); };
  win.HTMLElement.prototype.attachInternals = function() {
    const internals = nativeAttach.call(this);
    if (this.constructor.formAssociated !== true) return internals;
    const host = this;
    const value = doc.createElement("input");
    value.type = "hidden";
    const guard = doc.createElement("input");
    guard.type = "text";
    guard.hidden = true;
    guard.tabIndex = -1;
    const r = { host, value, guard, submission: null, message: "", appliedMessage: "",
      validity: Object.freeze(Object.fromEntries([...flags.map(k => [k, false]), ["valid", true]])) };
    records.add(r);
    const invalid = () => host.dispatchEvent(new win.Event("invalid", { cancelable: true }));
    guard.addEventListener("invalid", event => {
      event.stopImmediatePropagation();
      if (!invalid()) event.preventDefault();
    });
    function willValidate() {
      sync(r);
      return !host.hasAttribute("readonly") && guard.willValidate;
    }
    function checkValidity() {
      if (!willValidate() || r.validity.valid) return true;
      invalid();
      return false;
    }
    Object.defineProperties(internals, {
      form: { get: () => owner(host) },
      validity: { get: () => r.validity },
      validationMessage: { get: () => willValidate() ? r.message : "" },
      willValidate: { get: willValidate },
      setFormValue: { value(next, state) {
        if (arguments.length === 0) throw new TypeError("Expected submission value");
        if (next !== null && typeof next !== "string") throw new Error("UNSUPPORTED_FACE_NON_STRING_VALUE");
        if (state !== undefined && state !== next) throw new Error("UNSUPPORTED_FACE_RESTORE_STATE");
        r.submission = next;
        sync(r);
      }},
      setValidity: { value(next = {}, message = "", anchor) {
        const values = Object.fromEntries(flags.map(k => [k, Boolean(next[k])]));
        const valid = !Object.values(values).some(Boolean);
        message = String(message);
        if (!valid && !message) throw new TypeError("Invalid control requires a validation message");
        if (anchor !== undefined && (!(anchor instanceof win.HTMLElement) ||
            !(host.contains(anchor) || anchor.getRootNode()?.host === host))) {
          throw error("Anchor must belong to custom element", "NotFoundError");
        }
        r.validity = Object.freeze({ ...values, valid });
        r.message = valid ? "" : message;
        sync(r);
      }},
      checkValidity: { value: checkValidity },
      reportValidity: { value: checkValidity }
    });
    return internals;
  };
  // Reconcile ownership before synchronous entry points; native click activation
  // bypasses a JS requestSubmit wrapper, so synchronize before it executes.
  const nativeFormData = win.FormData;
  win.FormData = class extends nativeFormData {
    constructor(...args) { syncAll(); super(...args); }
  };
  for (const key of ["checkValidity", "reportValidity", "requestSubmit"]) {
    const native = win.HTMLFormElement.prototype[key];
    win.HTMLFormElement.prototype[key] = function(...args) { syncAll(); return native.apply(this, args); };
  }
  win.addEventListener("click", syncAll, true);
  const observer = new win.MutationObserver(syncAll);
  observer.observe(doc, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["name", "form", "disabled", "readonly", "id"] });
  return () => { observer.disconnect(); win.removeEventListener("click", syncAll, true); };
}
module.exports = { installFormInternalsPrototype };
