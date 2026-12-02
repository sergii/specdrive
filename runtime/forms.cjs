// Limited DOM form interactions, not physical keyboard or browser file picker emulation.
const MAX_UPLOAD = 8 * 1024 * 1024;
const event = (win, node, name) => node.dispatchEvent(new win.Event(name, { bubbles: true }));

function selectOption(win, node, selected) {
  if (node.tagName !== "OPTION") throw new Error("UNSUPPORTED_SELECT_TARGET");
  const select = node.closest("select");
  if (!select || select.disabled || node.disabled || node.closest("optgroup")?.disabled || select.matches(":disabled")) throw new Error("Element is disabled");
  if (!selected && !select.multiple) throw new Error("UNSUPPORTED_UNSELECT_SINGLE");
  if (node.selected !== selected) {
    node.selected = selected;
    event(win, select, "input");
    event(win, select, "change");
  }
  return true;
}

// Implicit submission is restricted to ordinary single-line form controls.
function submitOnEnter(node) {
  if (node.tagName !== "INPUT" || !node.form) return;
  const form = node.form;
  const submitter = Array.from(form.elements).find(el =>
    (el.tagName === "BUTTON" && el.type === "submit") ||
    (el.tagName === "INPUT" && ["submit", "image"].includes(el.type)));
  if (submitter) {
    if (!submitter.matches(":disabled")) submitter.click();
    return;
  }
  const blocking = Array.from(form.elements).filter(el => el.tagName === "INPUT" &&
    ["text","search","url","tel","email","password","date","month","week","time","datetime-local","number"].includes(el.type));
  if (blocking.length <= 1) form.requestSubmit();
}

// A bounded editing-host subset. Real DOM selection and cancelable events,
// not an editor-specific setter, trusted input, or physical key navigation.
function explicitEditingHost(node) {
  return node.matches('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]') &&
    !node.closest("[inert], [hidden]") && node.isConnected;
}
// Structural diagnostics only: never include field values, editor text, IDs or HTML.
function editingState(win, node) {
  const selection = win.getSelection();
  const point = selection.anchorNode;
  const listboxes = Array.from(win.document.querySelectorAll('[role="listbox"]')).slice(0, 8);
  const active = node.getAttribute("aria-activedescendant");
  return {
    focused: win.document.activeElement === node,
    selection_type: point?.nodeType ?? null,
    selection_inside: Boolean(point && node.contains(point)),
    collapsed: selection.isCollapsed,
    anchor_offset: selection.anchorOffset,
    editor_text_length: node.textContent.length,
    controls_present: node.hasAttribute("aria-controls"),
    active_descendant_present: Boolean(active && win.document.getElementById(active)),
    listboxes: listboxes.map(box => ({
      hidden: box.hidden || box.getAttribute("aria-hidden") === "true" || win.getComputedStyle(box).display === "none" || win.getComputedStyle(box).visibility === "hidden",
      options: box.querySelectorAll('[role="option"]').length,
      selected: box.querySelectorAll('[aria-selected="true"],[aria-selected=""]').length
    }))
  };
}
// A listbox may be rendered before its initial selection and keyboard listener
// are ready. Observe only a nearby, unambiguous listbox; never select an item,
// call application internals, or retry a key that has already been dispatched.
function pendingEditingListbox(win, node) {
  for (let root = node.parentElement, depth = 0; root && root !== win.document.body && depth < 5; root = root.parentElement, depth++) {
    if (Array.from(root.querySelectorAll('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]')).some(el => el !== node && !node.contains(el))) return null;
    const boxes = Array.from(root.querySelectorAll('[role="listbox"]')).filter(box =>
      !box.closest('[hidden],[aria-hidden="true"]') && win.getComputedStyle(box).display !== "none" &&
      win.getComputedStyle(box).visibility !== "hidden" && box.querySelector('[role="option"]'));
    if (boxes.length > 1) return null;
    if (boxes.length === 1) {
      const box = boxes[0];
      const active = node.getAttribute("aria-activedescendant");
      if (box.querySelector('[role="option"][aria-selected="true"],[role="option"][aria-selected=""]') ||
          (active && box.contains(win.document.getElementById(active)))) return null;
      return box;
    }
  }
  return null;
}
async function waitForEditingListbox(win, node) {
  const box = pendingEditingListbox(win, node);
  if (!box) return;
  // Observe the original menu instead of repeatedly querying computed styles
  // across the document. Use a host deadline independent of page timers.
  await new Promise(resolve => {
    const ready = () => {
      const active = node.getAttribute("aria-activedescendant");
      return !node.isConnected || !box.isConnected || win.document.activeElement !== node ||
        box.hidden || box.getAttribute("aria-hidden") === "true" ||
        Boolean(box.querySelector('[role="option"][aria-selected="true"],[role="option"][aria-selected=""]')) ||
        Boolean(active && box.contains(win.document.getElementById(active)));
    };
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new win.MutationObserver(() => { if (ready()) finish(); });
    const timer = setTimeout(finish, 300);
    observer.observe(box, {subtree:true, childList:true, attributes:true, attributeFilter:["aria-selected","hidden","aria-hidden"]});
    observer.observe(node, {attributes:true, attributeFilter:["aria-activedescendant"]});
    if (ready()) finish();
  });
}
// Diagnostic-only host-side phase markers survive a blocked browser IPC call.
function editingWatchdog(phase) {
  const path = process.env.SPECDRIVE_EDITING_WATCHDOG_FILE;
  if (!path) return;
  try {
    require("node:fs").appendFileSync(path, JSON.stringify({pid:process.pid, time:Date.now(), phase}) + "\n");
  } catch (_) { /* Diagnostics must not change editing behavior. */ }
}
async function sendEditingKeys(win, node, keys, realClock, checkpoint) {
  if (!realClock) throw new Error("UNSUPPORTED_EDITOR_VIRTUAL_CLOCK");
  const special = new Set(["Enter", "Tab", "ArrowUp", "Escape"]);
  if (keys.some(item => !(item.kind === "text" && typeof item.value === "string" && !/[\r\n\t]/.test(item.value)) &&
      !(item.kind === "special" && special.has(item.value)) &&
      !(item.kind === "chord" && item.value === "Enter" && item.control === true))) throw new Error("UNSUPPORTED_EDITOR_KEY");
  node.focus();
  if (win.document.activeElement !== node) throw new Error("UNSUPPORTED_EDITOR_FOCUS");
  const selection = win.getSelection();
  const inside = range => node.contains(range.startContainer) && node.contains(range.endContainer) &&
    ![range.startContainer, range.endContainer].some(n => (n.nodeType === 1 ? n : n.parentElement)?.closest('[contenteditable="false"]'));
  if (!selection.rangeCount || !inside(selection.getRangeAt(0))) {
    const range = win.document.createRange();
    range.selectNodeContents(node); range.collapse(false);
    selection.removeAllRanges(); selection.addRange(range);
  }
  // Legacy keyCode/which still appear in browser editor keyboard handlers.
  // Only derive codes for the explicit named keys and unambiguous ASCII letters/digits.
  const keyCodes = { Enter: 13, Tab: 9, ArrowUp: 38, Escape: 27, Control: 17, " ": 32 };
  const physicalCodes = { Enter: "Enter", Tab: "Tab", ArrowUp: "ArrowUp", Escape: "Escape", Control: "ControlLeft", " ": "Space" };
  const keyboard = (type, key, ctrlKey = false) => {
    const keyCode = keyCodes[key] ?? (/^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0);
    return node.dispatchEvent(new win.KeyboardEvent(type, {
      key, code: physicalCodes[key] ?? "", keyCode, which: keyCode, ctrlKey, bubbles: true, cancelable: type === "keydown", composed: true
    }));
  };
  // Let the engine's queued selectionchange event reach the editor.
  const traceTab = keys.some(item => item.kind === "special" && item.value === "Tab");
  if (traceTab) editingWatchdog("tab.initial_turn.begin");
  await new Promise(resolve => win.setTimeout(resolve, 0));
  if (traceTab) editingWatchdog("tab.initial_turn.end");
  for (const item of keys) {
    for (const key of item.kind === "text" ? Array.from(item.value) : [item.value]) {
      if (!node.isConnected || win.document.activeElement !== node) throw new Error("UNSUPPORTED_EDITOR_FOCUS");
      // An asynchronously populated editor menu can insert its items before
      // installing keyboard handlers in a rendering callback. Give the real
      // frame and its promise continuations a chance to run before Tab.
      if (item.kind === "special" && key === "Tab") {
        if (checkpoint) {
          editingWatchdog("tab.pre_checkpoint.begin");
          await checkpoint();
          editingWatchdog("tab.pre_checkpoint.end");
          editingWatchdog("tab.listbox.begin");
          await waitForEditingListbox(win, node);
          editingWatchdog("tab.listbox.end");
        }
        editingWatchdog("tab.animation_frame.begin");
        await new Promise(resolve => win.requestAnimationFrame(resolve));
        editingWatchdog("tab.animation_frame.end");
        editingWatchdog("tab.pre_dispatch_turn.begin");
        await new Promise(resolve => win.setTimeout(resolve, 0));
        editingWatchdog("tab.pre_dispatch_turn.end");
        if (!node.isConnected || win.document.activeElement !== node) throw new Error("UNSUPPORTED_EDITOR_FOCUS");
      }
      const control = item.kind === "chord";
      if (control) keyboard("keydown", "Control", true);
      try {
        if (key === "Tab") editingWatchdog("tab.keydown.begin");
        const defaultAllowed = keyboard("keydown", key, control);
        if (key === "Tab") editingWatchdog(defaultAllowed ? "tab.keydown.end.default_allowed" : "tab.keydown.end.cancelled");
        if (defaultAllowed && !control) {
          // On an empty editing host there is no previous line to move to.
          // The keydown still reaches application handlers; no synthetic edit is made.
          if (key === "ArrowUp" && node.textContent === "" &&
              Array.from(node.querySelectorAll("*")).every(el => ["P", "DIV", "BR", "SPAN"].includes(el.tagName)) &&
              selection.isCollapsed) continue;
          if (item.kind !== "text" && key !== "Enter") {
            const details = key === "Tab" && checkpoint ? " " + JSON.stringify(editingState(win, node)) : "";
            throw new Error("UNSUPPORTED_EDITOR_DEFAULT_KEY: " + key + details);
          }
          const inputType = item.kind === "text" ? "insertText" : "insertParagraph";
          const data = item.kind === "text" ? key : null;
          if (node.dispatchEvent(new win.InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true, composed: true }))) {
            if (item.kind !== "text") throw new Error("UNSUPPORTED_EDITOR_PARAGRAPH");
            if (win.document.activeElement !== node || selection.rangeCount !== 1 || !inside(selection.getRangeAt(0))) throw new Error("UNSUPPORTED_EDITOR_SELECTION");
            const range = selection.getRangeAt(0);
            range.deleteContents();
            if (range.startContainer.nodeType === win.Node.TEXT_NODE) {
              const offset = range.startOffset;
              const text = range.startContainer;
              text.insertData(offset, data);
              range.setStart(text, offset + data.length);
            } else {
              const text = win.document.createTextNode(data);
              range.insertNode(text); range.setStart(text, data.length);
            }
            range.collapse(true);
            selection.removeAllRanges(); selection.addRange(range);
            node.dispatchEvent(new win.InputEvent("input", { inputType, data, bubbles: true, composed: true }));
          }
        }
      } finally {
        if (key === "Tab") editingWatchdog("tab.keyup.begin");
        keyboard("keyup", key, control);
        if (key === "Tab") editingWatchdog("tab.keyup.end");
        if (control) keyboard("keyup", "Control");
      }
      // Drain a normal event-loop turn, including queued selectionchange, rather than dispatching a fabricated event.
      if (key === "Tab") editingWatchdog("tab.post_dispatch_turn.begin");
      await new Promise(resolve => win.setTimeout(resolve, 0));
      if (key === "Tab") editingWatchdog("tab.post_dispatch_turn.end");
      // A real request triggered by input may populate or filter the editor menu.
      // The bridge owns the deadline; never retry an already dispatched key.
      if (checkpoint) {
        if (key === "Tab") editingWatchdog("tab.post_checkpoint.begin");
        await checkpoint();
        if (key === "Tab") editingWatchdog("tab.post_checkpoint.end");
      }
    }
  }
  return true;
}
function sendKeys(win, node, keys, implicitSubmit = false, focusAware = false, realClock = true, checkpoint = null) {
  if (focusAware && explicitEditingHost(node)) return sendEditingKeys(win, node, keys, realClock, checkpoint);
  const text = node.tagName === "TEXTAREA" || (node.tagName === "INPUT" && ["text", "search", "tel", "url", "password"].includes(node.type));
  if (!text) throw new Error("UNSUPPORTED_KEY_TARGET");
  if (node.matches(":disabled") || node.readOnly) throw new Error("Element is disabled or readonly");
  const special = new Set(["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", "Escape", "Tab"]);
  if (keys.some(key => key.kind !== "text" && !(key.kind === "special" && special.has(key.value)))) throw new Error("UNSUPPORTED_KEY");
  node.focus();
  for (const item of keys) {
    for (const key of item.kind === "text" ? Array.from(item.value) : [item.value]) {
      const down = new win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      if (node.dispatchEvent(down)) {
        let start = node.selectionStart ?? node.value.length, end = node.selectionEnd ?? start;
        let insert = item.kind === "text" ? key : null;
        if (key === "Enter" && item.kind === "special" && node.tagName === "TEXTAREA") insert = "\n";
        else if (key === "Enter" && item.kind === "special" && (implicitSubmit || focusAware)) submitOnEnter(node);
        if (item.kind === "special" && key === "Backspace") {
          if (start === end) start = Math.max(0, start - (Array.from(node.value.slice(0, start)).pop()?.length || 0));
          insert = "";
        }
        if (item.kind === "special" && key === "Delete") {
          if (start === end) end += Array.from(node.value.slice(end))[0]?.length || 0;
          insert = "";
        }
        if (insert !== null) {
          const value = node.value.slice(0, start) + insert + node.value.slice(end);
          if (value !== node.value) {
            node.value = value;
            node.setSelectionRange(start + insert.length, start + insert.length);
            event(win, node, "input");
          }
        } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) {
          const pos = key === "Home" ? 0 : key === "End" ? node.value.length :
            key === "ArrowLeft" ? Math.max(0, start - 1) : Math.min(node.value.length, end + 1);
          node.setSelectionRange(pos, pos);
        }
      }
      node.dispatchEvent(new win.KeyboardEvent("keyup", { key, bubbles: true }));
    }
  }
  return true;
}

function sendPageKeys(win, keys, focusAware = false, realClock = true, checkpoint = null) {
  const node = win.document.activeElement;
  if (!node) throw new Error("UNSUPPORTED_KEY_TARGET");
  if (focusAware && explicitEditingHost(node)) return sendEditingKeys(win, node, keys, realClock, checkpoint);
  if (node.tagName === "TEXTAREA" || (node.tagName === "INPUT" && ["text","search","tel","url","password"].includes(node.type))) {
    return sendKeys(win, node, keys, true);
  }
  // Non-editable targets receive only explicitly supported named events.
  if (keys.some(key => key.kind !== "special" || !["Enter","Escape","ArrowLeft","ArrowRight"].includes(key.value))) throw new Error("UNSUPPORTED_KEY_TARGET");
  for (const { value: key } of keys) {
    const down = new win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    if (node.dispatchEvent(down) && key === "Enter" && node.matches("button, a[href], input[type=submit]") && !node.matches(":disabled")) node.click();
    node.dispatchEvent(new win.KeyboardEvent("keyup", { key, bubbles: true }));
  }
  return true;
}

const attached = new WeakMap();
function attachFiles(win, node, entries) {
  if (node.tagName !== "INPUT" || node.type !== "file") throw new Error("UNSUPPORTED_FILE_TARGET");
  if (node.matches(":disabled")) throw new Error("Element is disabled");
  if (!node.multiple && entries.length > 1) throw new Error("Multiple files require a multiple input");
  const buffers = entries.map(entry => Buffer.from(entry.data, "base64"));
  if (buffers.reduce((sum, buffer) => sum + buffer.length, 0) > MAX_UPLOAD) throw new Error("Upload byte limit exceeded");
  const files = entries.map((entry, index) => new win.File([new Uint8Array(buffers[index])], entry.name, {type: entry.type}));
  // jsdom does not expose a writable native FileList. Keep the limitation explicit.
  Object.defineProperty(files, "item", {value: i => files[i] || null});
  Object.freeze(files);
  Object.defineProperty(node, "files", {configurable: true, get: () => files});
  attached.set(node, files);
  event(win, node, "input");
  event(win, node, "change");
  return true;
}

function installFormData(win) {
  const Native = win.FormData;
  if (!Native) return;
  win.FormData = class extends Native {
    constructor(form, submitter) {
      if (form === undefined) super();
      else if (submitter === undefined) super(form);
      else super(form, submitter);
      if (!form) return;
      const fields = Array.from(form.elements || []);
      const names = new Set(fields.filter(node => attached.has(node) && node.name && !node.matches(":disabled")).map(node => node.name));
      for (const name of names) {
        const matching = fields.filter(node => node.name === name && !node.matches(":disabled"));
        if (matching.some(node => node.type !== "file" || !attached.has(node))) throw new Error("UNSUPPORTED_SHARED_FILE_FIELD_NAME");
        this.delete(name);
        for (const node of matching) for (const file of attached.get(node)) this.append(name, file, file.name);
      }
    }
  };
}

async function nodeFormData(win, form) {
  const output = new FormData();
  let size = 0;
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") {
      size += Buffer.byteLength(value);
      output.append(name, value);
    } else {
      // Rack treats a browser's unnamed empty file part as no uploaded file.
      // Do not manufacture a blob filename for an unselected input.
      if (value.name === "" && value.size === 0) continue;
      size += value.size;
      if (size > MAX_UPLOAD) throw new Error("Upload byte limit exceeded");
      const bytes = await new Promise((resolve, reject) => {
        const reader = new win.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("File read failed"));
        reader.readAsArrayBuffer(value);
      });
      output.append(name, new Blob([bytes], {type: value.type}), value.name || "blob");
    }
    if (size > MAX_UPLOAD) throw new Error("Upload byte limit exceeded");
  }
  return output;
}

// Opt-in native form navigation for explicitly Turbo-disabled forms.
// jsdom's pinned implementation dispatches submit and then reports navigation
// as unimplemented. Use the same internal event dispatcher, not a listener
// that would race application preventDefault handlers.
const navigationDocuments = new WeakMap();
const patchedEngines = new Set();
function installNativeFormNavigation(win, state, engine) {
  const version = require(engine + "/package.json").version;
  if (!["26.1.0", "31.0.0"].includes(version)) throw new Error("UNSUPPORTED_NATIVE_FORM_ENGINE_VERSION");
  const root = engine + "/lib/jsdom/living/";
  const utils = require(engine + (version === "26.1.0" ? "/lib/jsdom/living/generated/utils.js" : "/lib/generated/idl/utils.js"));
  const SubmitEvent = require(engine + (version === "26.1.0" ? "/lib/jsdom/living/generated/SubmitEvent.js" : "/lib/generated/idl/SubmitEvent.js"));
  const { fireAnEvent } = require(root + "helpers/events.js");
  const { isSubmitButton } = require(root + "helpers/form-controls.js");
  const prototype = require(root + "nodes/HTMLFormElement-impl.js").implementation.prototype;
  navigationDocuments.set(utils.implForWrapper(win.document), { win, state });
  if (patchedEngines.has(engine)) return;
  const original = prototype.requestSubmit;
  const submitting = new WeakSet();
  prototype.requestSubmit = function(submitter = null) {
    const context = navigationDocuments.get(this._ownerDocument);
    const form = utils.wrapperForImpl(this);
    if (!context || form.getAttribute("data-turbo") !== "false") return original.call(this, submitter);
    const { win, state } = context;
    if (submitter !== null && !isSubmitButton(submitter)) throw new TypeError("The specified element is not a submit button");
    if (submitter !== null && submitter.form !== this) throw new win.DOMException("The specified element is not owned by this form element", "NotFoundError");
    if (!form.isConnected || submitting.has(this)) return;
    const button = submitter === null ? null : utils.wrapperForImpl(submitter);
    submitting.add(this);
    try {
      if (!form.noValidate && !button?.formNoValidate && !this.reportValidity()) return;
      if (!fireAnEvent("submit", this, SubmitEvent, { bubbles: true, cancelable: true, submitter })) return;
      if (!form.isConnected) return;
      if (state.disposed || !state.acceptNavigation || state.nativeNavigation) throw new Error("UNSUPPORTED_NATIVE_FORM_NAVIGATION_TIMING");
      const attr = (name, fallback) => button?.hasAttribute("form" + name) ? button.getAttribute("form" + name) : fallback;
      const method = attr("method", form.method).toUpperCase();
      const enctype = attr("enctype", form.enctype).toLowerCase();
      const target = attr("target", form.getAttribute("target") ?? win.document.querySelector("base[target]")?.getAttribute("target") ?? "");
      if (!["GET", "POST"].includes(method) || enctype !== "application/x-www-form-urlencoded" || !["", "_self"].includes(target.toLowerCase())) throw new Error("UNSUPPORTED_NATIVE_FORM_OPTIONS");
      if (button?.type === "image" || Array.from(form.elements).some(control => control.type === "file" && control.name && !control.matches(":disabled"))) throw new Error("UNSUPPORTED_NATIVE_FORM_FILE_OR_IMAGE");
      if (form.acceptCharset && !/^utf-8$/i.test(form.acceptCharset.trim())) throw new Error("UNSUPPORTED_NATIVE_FORM_CHARSET");
      const action = attr("action", form.action);
      const url = new win.URL(action || win.location.href, win.document.baseURI);
      if (url.origin !== win.location.origin || url.username || url.password || url.hash) throw new Error("UNSUPPORTED_NATIVE_FORM_DESTINATION");
      const formData = button ? new win.FormData(form, button) : new win.FormData(form);
      const params = new win.URLSearchParams();
      const normalize = value => value.replace(/\r\n|\r|\n/g, "\r\n");
      for (const [key, value] of formData) {
        if (typeof value !== "string") throw new Error("UNSUPPORTED_NATIVE_FORM_FILE");
        params.append(normalize(key), normalize(value));
      }
      const body = params.toString();
      if (Buffer.byteLength(body) > MAX_UPLOAD) throw new Error("Native form body limit exceeded");
      if (method === "GET") url.search = body;
      state.nativeNavigation = { url: url.href, method, body: method === "POST" ? body : null };
    } finally {
      submitting.delete(this);
    }
  };
  patchedEngines.add(engine);
}

// Document-scoped object URLs backed by actual Blob data, not a simulated
// image decoder. No synthetic load/animation events or external requests.
function installBlobURLs(win, state) {
  if (!win.Blob || !win.URL) throw new Error("UNSUPPORTED_BLOB_URL_API");
  if (typeof win.URL.createObjectURL === "function" || typeof win.URL.revokeObjectURL === "function") throw new Error("UNSUPPORTED_EXISTING_BLOB_URL_IMPLEMENTATION");
  const { randomUUID } = require("node:crypto");
  const blobs = new Map();
  let size = 0;
  Object.defineProperties(win.URL, {
    createObjectURL: { configurable: true, writable: true, value(blob) {
      if (!(blob instanceof win.Blob)) throw new win.TypeError("Expected Blob");
      if (state.disposed) throw new Error("Document disposed");
      if (blobs.size >= 64 || size + blob.size > 2 * MAX_UPLOAD) throw new Error("Blob URL registry limit exceeded");
      const url = "blob:" + win.location.origin + "/" + randomUUID();
      blobs.set(url, blob);
      size += blob.size;
      return url;
    } },
    revokeObjectURL: { configurable: true, writable: true, value(url) {
      const key = String(url);
      const blob = blobs.get(key);
      if (blob) { blobs.delete(key); size -= blob.size; }
    } }
  });
  state.fetchBlobURL = async request => {
    if (!["GET", "HEAD"].includes(request.method) || request.headers.has("range")) throw new TypeError("Unsupported blob URL request");
    const key = new URL(request.url);
    key.hash = "";
    const blob = blobs.get(key.href);
    if (!blob || state.disposed) throw new TypeError("Blob URL unavailable");
    request.signal.throwIfAborted();
    let bytes = null;
    if (request.method === "GET") {
      bytes = await new Promise((resolve, reject) => {
        const reader = new win.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("Blob read failed"));
        reader.onabort = () => reject(new win.DOMException("Blob read aborted", "AbortError"));
        reader.readAsArrayBuffer(blob);
      });
    }
    request.signal.throwIfAborted();
    if (state.disposed) throw new TypeError("Blob URL unavailable");
    const response = new Response(bytes, { headers: { "content-type": blob.type, "content-length": String(blob.size) } });
    Object.defineProperty(response, "url", { value: request.url });
    return response;
  };
  state.clearBlobURLs = () => { blobs.clear(); size = 0; };
}

// Logical user activation only. Do not patch HTMLElement.click or fabricate
// pointer coordinates, hit testing, or trusted browser events.
function focusForActivation(node) {
  if (!node.isConnected || node.matches(":disabled") || node.closest("[inert]")) return false;
  const target = node.closest("button, input, textarea, select, a[href], [tabindex], [contenteditable=true], [contenteditable=''], [contenteditable=plaintext-only]");
  if (target && !target.matches(":disabled, input[type=hidden]") && typeof target.focus === "function") {
    if (target.closest("[hidden]")) return false;
    target.focus();
  }
  return true;
}
function activate(node, focusAware = false) {
  if (!focusAware || focusForActivation(node)) node.click();
  return true;
}

// Capybara Selenium 3.40 clicks non-editable hosts before its contenteditable
// check, and types only when the target itself is editable. Keep this narrow
// compatibility path distinct from text editing or invoking a custom setter.
function clickNonEditableFormHost(win, node, value, focusAware = false) {
  if (typeof value !== "string" || !node.isConnected) return false;
  const ctor = win.customElements.get(node.localName);
  if (!ctor || !(node instanceof ctor) || ctor.formAssociated !== true) return false;
  if (node.matches(":disabled") || node.hasAttribute("disabled") || node.hasAttribute("readonly")) return false;
  let descriptor;
  for (let proto = ctor.prototype; proto && proto !== win.HTMLElement.prototype; proto = Object.getPrototypeOf(proto)) {
    descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor) break;
  }
  if (!descriptor || typeof descriptor.get !== "function" || typeof descriptor.set !== "function") return false;
  // Inherited editable hosts and designMode need real editing semantics.
  if (String(win.document.designMode).toLowerCase() === "on" || node.isContentEditable === true) return false;
  for (let current = node; current; current = current.parentElement) {
    const attr = current.getAttribute("contenteditable")?.toLowerCase();
    if (attr === "false") break;
    if (["", "true", "plaintext-only"].includes(attr)) return false;
  }
  const editable = Array.from(node.querySelectorAll('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]'));
  if (!editable.length) return false;
  if (focusAware) {
    // Only a unique explicit editable root is supported. No guessing a hit target.
    if (editable.length !== 1 || editable[0].closest("[inert], [hidden]") || !focusForActivation(editable[0])) return false;
    if (win.document.activeElement !== editable[0]) throw new Error("UNSUPPORTED_EDITOR_FOCUS");
  }
  node.click();
  return true;
}

// Synthetic string clipboard payloads only. No OS clipboard, trusted paste,
// file transfers, drag/drop behavior, or automatic editing default action.
function installSyntheticClipboard(win) {
  const hasTransfer = typeof win.DataTransfer === "function";
  const hasClipboard = typeof win.ClipboardEvent === "function";
  if (hasTransfer && hasClipboard) return;
  if (hasTransfer || hasClipboard) throw new Error("UNSUPPORTED_PARTIAL_CLIPBOARD_IMPLEMENTATION");
  const payloads = new WeakMap();
  const format = value => {
    const name = String(value).toLowerCase();
    return name === "text" ? "text/plain" : name === "url" ? "text/uri-list" : name;
  };
  const emptyFiles = Object.freeze(Object.defineProperty([], "item", { value: () => null }));
  class DataTransfer extends win.Object {
    constructor() { super(); payloads.set(this, new Map()); }
    get types() { return Object.freeze(Array.from(payloads.get(this).keys())); }
    get files() { return emptyFiles; }
    get items() {
      // Read-only snapshot of string items; mutations go through setData/clearData.
      const items = Array.from(payloads.get(this), ([type, value]) => Object.freeze({
        kind: "string", type,
        getAsFile: () => null,
        getAsString(callback) {
          if (typeof callback === "function") win.setTimeout(() => callback(value), 0);
        }
      }));
      Object.defineProperty(items, "item", { value: index => items[index] ?? null });
      return Object.freeze(items);
    }
    setData(type, data) { payloads.get(this).set(format(type), String(data)); }
    getData(type) { return payloads.get(this).get(format(type)) ?? ""; }
    clearData(type) {
      const data = payloads.get(this);
      if (type === undefined) data.clear(); else data.delete(format(type));
    }
  }
  class ClipboardEvent extends win.Event {
    constructor(type, init = {}) {
      super(type, init);
      const data = init?.clipboardData ?? null;
      if (data !== null && !payloads.has(data)) throw new win.TypeError("Expected synthetic DataTransfer");
      Object.defineProperty(this, "clipboardData", { value: data, enumerable: true });
    }
  }
  Object.defineProperties(win, {
    DataTransfer: { value: DataTransfer, writable: true, configurable: true },
    ClipboardEvent: { value: ClipboardEvent, writable: true, configurable: true }
  });
}

module.exports = { installSyntheticClipboard, activate, clickNonEditableFormHost, selectOption, sendKeys, sendPageKeys, attachFiles, installFormData, nodeFormData, installNativeFormNavigation, installBlobURLs, MAX_UPLOAD };
