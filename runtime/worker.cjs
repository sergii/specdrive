const readline = require("node:readline");
const { createHash } = require("node:crypto");
const vm = require("node:vm");
const { VirtualClock } = require("./virtual_clock.cjs");
const forms = require("./forms.cjs");
const { installWebSocket } = require("./websocket.cjs");
const { installStaticMedia } = require("./media.cjs");
const { installLogicalDOM, installFullscreenDetection, installDialogs, installScrollIntent, installEmptyRangeGeometry, installLogicalCaretGeometry } = require("./logical_dom.cjs");
const { installObservers } = require("./observers.cjs");
let pageState;
let commandPhases = null;
let bootMs = null;
let bootReported = false;
let confirmScope = null;
const turn = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 1));
let bundleEntry = null;
let bundleOutcome = null;
let importmapOutcome = null;
const BUNDLE_MARKER = '<script data-domstride-cache="bundle"></script>';
const MAX_BUNDLE_BYTES = 8 * 1024 * 1024;
const engine = process.argv[2] || "jsdom";
let window, closeWindow, createWindow, assetParser, assetVirtualConsole;
// Native Storage snapshots per origin in this worker's single top-level session.
// No disk persistence, cross-worker sharing, storage events or multi-window semantics.
const navigationStorage = new Map();
const documentPreloads = new Map();
const documentPreloadProfile = process.argv[3] || "off";
function installPreloadFixtures(win) {
  if (documentPreloadProfile !== "push-fixture-cdp" || !documentPreloads.size) return;
  // Provide only the test-patchable surfaces. Never register a real service
  // worker, grant a permission or invent a subscription.
  if (!("Notification" in win)) {
    class FixtureNotification {
      constructor() { throw new win.DOMException("Notifications unavailable", "NotSupportedError"); }
      static get permission() { return "denied"; }
      static async requestPermission() { throw new win.DOMException("Notifications unavailable", "NotSupportedError"); }
    }
    Object.defineProperty(win, "Notification", {value:FixtureNotification, configurable:true});
  }
  if (!("serviceWorker" in win.navigator)) {
    const container = new win.EventTarget();
    container.getRegistration = async () => undefined;
    container.register = async () => { throw new win.DOMException("Service workers unavailable", "NotSupportedError"); };
    Object.defineProperty(win.navigator, "serviceWorker", {value:container, configurable:true});
  }
  for (const source of documentPreloads.values()) win.eval(source);
}
function captureNavigationStorage(win) {
  const origin = win.location.origin;
  if (origin === "null" || !/^https?:\/\//.test(origin)) return;
  if (!navigationStorage.has(origin) && navigationStorage.size >= 8) throw new Error("NAVIGATION_STORAGE_ORIGIN_LIMIT");
  const snapshot = {};
  for (const kind of ["localStorage", "sessionStorage"]) {
    const storage = win[kind];
    const entries = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      entries.push([key, storage.getItem(key)]);
    }
    snapshot[kind] = entries;
  }
  navigationStorage.set(origin, snapshot);
}
function restoreNavigationStorage(win) {
  const snapshot = navigationStorage.get(win.location.origin);
  if (!snapshot) return;
  for (const kind of ["localStorage", "sessionStorage"]) {
    for (const [key, value] of snapshot[kind]) win[kind].setItem(key, value);
  }
}
const javascriptErrors = [];
const errorListeners = new Set();
class JavaScriptFailure extends Error {}
function reportJavaScript(error, source) {
  const message = error?.stack || error?.message || String(error);
  if (!javascriptErrors.some(item => item.message === message)) {
    javascriptErrors.push({ source, message });
    for (const listener of [...errorListeners]) listener();
  }
}
function checkJavaScript() {
  if (!javascriptErrors.length) return;
  const errors = javascriptErrors.splice(0);
  throw new JavaScriptFailure(errors.map(e => "[" + e.source + "] " + e.message).join("\n"));
}
function installErrorCapture(win) {
  win.addEventListener("error", event => {
    reportJavaScript(event.error || event.message || "Window error", "window.error");
  });
  win.addEventListener("unhandledrejection", event => {
    reportJavaScript(event.reason, "window.unhandledrejection");
  });
  // Keep plain console messages diagnostic, but catch Error objects logged by frameworks.
  const originalError = win.console.error.bind(win.console);
  win.console.error = (...args) => {
    for (const arg of args) {
      if (arg && typeof arg === "object" && typeof arg.stack === "string") {
        reportJavaScript(arg, "console.error");
      }
    }
    originalError(...args);
  };
}
process.on("unhandledRejection", reason => reportJavaScript(reason, "process.unhandledRejection"));
let nextHandle = 0;
let handles = new Map(), identities = new WeakMap();
function handle(node) {
  if (!identities.has(node)) {
    const id = ++nextHandle;
    identities.set(node, id);
    handles.set(id, node);
  }
  return identities.get(node);
}
function resolveHandle(id) {
  const node = handles.get(id);
  if (!node || !node.isConnected || node.ownerDocument !== window.document) throw new Error("STALE_ELEMENT");
  return node;
}
function visible(node) {
  for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
    const style = window.getComputedStyle(n);
    if (n.hidden || style.display === "none" || ["hidden", "collapse"].includes(style.visibility) || n.type === "hidden") return false;
  }
  return true;
}
function visibleText(node) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1 || !visible(node) || ["SCRIPT", "STYLE", "TEMPLATE"].includes(node.tagName)) return "";
  return Array.from(node.childNodes, visibleText).join("");
}
function findHandles(message) {
  const root = message.root ? resolveHandle(message.root) : window.document;
  let nodes;
  if (message.kind_of_query === "css") {
    nodes = Array.from(root.querySelectorAll(message.query));
  } else if (engine === "happy-dom" && typeof window.document.evaluate !== "function") {
    nodes = require("./happy_xpath.cjs").select(message.query, root);
  } else {
    if (typeof window.document.evaluate !== "function") throw new Error("UNSUPPORTED_XPATH");
    const result = window.document.evaluate(message.query, root, null, 7, null);
    nodes = Array.from({ length: result.snapshotLength }, (_, i) => result.snapshotItem(i));
  }
  if (!message.prefetch) return nodes.map(handle);
  // Capybara owns filtering, matching and retry semantics. Return only initial metadata.
  return nodes.map(node => {
    const row = { id: handle(node), tag_name: node.tagName.toLowerCase() };
    if (message.uses_visibility) row.visible = visible(node);
    return row;
  });
}
// Only wait for in-flight application bridge requests. No fixed debounce
// guesses, synthetic selection, or direct calls into a rich-text editor.
async function editingCheckpoint() {
  const state = pageState;
  if (!state || state.mode !== "real" || state.fetches === 0) return;
  const deadline = performance.now() + 2000;
  while (state.fetches > 0) {
    if (state !== pageState || state.disposed) throw new Error("EDITOR_DOCUMENT_DISPOSED");
    if (performance.now() >= deadline) throw new Error("EDITOR_REQUEST_SETTLING_DEADLINE");
    await new Promise(resolve => setTimeout(resolve, 5));
    checkJavaScript();
  }
  await turn();
}
function nodeAction(message) {
  const node = resolveHandle(message.handle);
  switch (message.operation) {
    case "all_text": return node.textContent;
    case "visible_text": return visibleText(node);
    case "attribute": {
      const name = message.name;
      if (["checked", "selected", "disabled", "multiple", "readonly"].includes(name)) return node[name === "readonly" ? "readOnly" : name] ? "true" : null;
      if (name === "value" && "value" in node) return node.value;
      return node.getAttribute(name);
    }
    case "value": return node.tagName === "SELECT" && node.multiple ? Array.from(node.querySelectorAll("option")).filter(option => option.selected).map(option => option.value) : node.value ?? null;
    case "tag_name": return node.tagName.toLowerCase();
    case "visible": return visible(node);
    case "disabled": return node.matches(":disabled");
    case "checked": return Boolean(node.checked);
    case "selected": return Boolean(node.selected);
    case "click": return forms.activate(node, pageState?.interactionProfile === "focus-aware");
    case "select_option": return forms.selectOption(window, node, true);
    case "unselect_option": return forms.selectOption(window, node, false);
    case "send_keys": return forms.sendKeys(window, node, message.keys, false, pageState?.interactionProfile === "focus-aware", pageState?.mode === "real", pageState?.editorCheckpoint === "rack-requests" ? editingCheckpoint : null);
    case "attach_files":
      if (engine === "happy-dom") throw new Error("UNSUPPORTED_FILE_ENGINE");
      return forms.attachFiles(window, node, message.files);
    case "set":
      if (node.tagName === "INPUT" && ["checkbox", "radio"].includes(node.type)) {
        if (typeof message.value !== "boolean" || (node.type === "radio" && !message.value)) throw new Error("UNSUPPORTED_SET");
        if (node.matches(":disabled")) throw new Error("Element is disabled");
        // Preserve native activation events and radio-group behavior.
        if (node.checked !== message.value) forms.activate(node, pageState?.interactionProfile === "focus-aware");
        return true;
      }
      if (pageState?.formProfile === "face-proxy" && forms.clickNonEditableFormHost(window, node, message.value, pageState?.interactionProfile === "focus-aware")) return true;
      if (!["INPUT", "TEXTAREA"].includes(node.tagName) || ["checkbox", "radio", "file", "button", "submit"].includes(node.type)) throw new Error("UNSUPPORTED_SET");
      if (node.disabled || node.readOnly) throw new Error("Element is disabled or readonly");
      if (["logical", "logical-element-scroll", "logical-element-scroll-smooth-intent"].includes(pageState?.domProfile)) node.focus();
      node.value = String(message.value);
      if (["logical", "logical-element-scroll", "logical-element-scroll-smooth-intent"].includes(pageState?.domProfile) && typeof node.selectionStart === "number") node.setSelectionRange(node.value.length, node.value.length);
      node.dispatchEvent(new window.Event("input", { bubbles: true }));
      node.dispatchEvent(new window.Event("change", { bubbles: true }));
      return true;
    default: throw new Error("Unsupported node operation");
  }
}
let requestId = 0;
const pending = new Map();
const send = message => process.stdout.write(JSON.stringify(message) + "\n");
function rackRequest(url, method, headers = {}, body = null, redirect = "follow", bodyEncoding = null) {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    send({ kind: "request", request_id: id, url, method, headers, body, redirect, body_encoding: bodyEncoding });
  });
}
// Synchronous Rack request uses a dedicated reply descriptor, never stdin's
// readline buffer. The Ruby command loop executes the actual authenticated request.
function syncRackRequest(url, method, headers, body, bodyEncoding) {
  // Rack requests are serialized by the Ruby command loop. Async replies may
  // remain queued on stdin while this dedicated descriptor delivers the sync reply.
  const fs = require("node:fs");
  const id = ++requestId;
  const request = {kind:"request", request_id:id, sync:true, url, method, headers, body, redirect:"follow", body_encoding:bodyEncoding};
  const bytes = Buffer.from(JSON.stringify(request) + "\n");
  // Inherited pipes can be nonblocking (including on Linux CI). Wait only
  // for transient readiness, with a single deadline for the entire exchange.
  const deadline = performance.now() + 10000;
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  const io = operation => {
    for (;;) {
      if (performance.now() >= deadline) throw new Error("Sync Rack transport timeout");
      try { return operation(); }
      catch (error) {
        if (!["EAGAIN", "EWOULDBLOCK", "EINTR"].includes(error.code)) throw error;
        Atomics.wait(sleeper, 0, 0, Math.min(5, Math.max(0, deadline - performance.now())));
      }
    }
  };
  let written = 0;
  while (written < bytes.length) {
    const count = io(() => fs.writeSync(1, bytes, written, bytes.length - written));
    if (!count) throw new Error("Sync Rack request channel closed");
    written += count;
  }
  const read = size => {
    const data = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const count = io(() => fs.readSync(3, data, offset, size - offset, null));
      if (!count) throw new Error("Sync Rack channel closed");
      offset += count;
    }
    return data;
  };
  const size = read(4).readUInt32BE(0);
  if (size > 16 * 1024 * 1024) throw new Error("Sync response limit exceeded");
  const reply = JSON.parse(read(size).toString("utf8"));
  if (reply.request_id !== id || reply.kind !== "response" || !reply.ok) throw new Error("Sync Rack request failed");
  return reply;
}
function installSyncXHR(win, state) {
  const Native = win.XMLHttpRequest;
  const records = new WeakMap();
  const fail = message => { throw new win.DOMException(message, "NotSupportedError"); };
  class RackXHR extends Native {
    open(method, url, async = true, user, password) {
      if (async !== false) { records.delete(this); return super.open(method, url, async, user, password); }
      const target = new URL(url, win.location.href);
      method = String(method).toUpperCase();
      if (target.origin !== "http://example.test" || target.username || target.password ||
          user != null || password != null || !["GET","HEAD","POST","PUT","PATCH","DELETE"].includes(method)) fail("UNSUPPORTED_SYNC_XHR_TARGET");
      records.set(this, {url:target.href, method, headers:new Headers(), readyState:1, response:null});
      this.dispatchEvent(new win.Event("readystatechange"));
    }
    get readyState() { return records.get(this)?.readyState ?? super.readyState; }
    get status() { const r = records.get(this); return r ? r.response?.status ?? 0 : super.status; }
    get responseText() { const r = records.get(this); return r ? r.response?.body ?? "" : super.responseText; }
    get response() { return records.has(this) ? this.responseText : super.response; }
    get responseURL() { const r = records.get(this); return r ? r.response?.url ?? "" : super.responseURL; }
    setRequestHeader(name,value) {
      const r = records.get(this);
      if (!r) return super.setRequestHeader(name,value);
      if (r.readyState !== 1) throw new win.DOMException("Not opened", "InvalidStateError");
      if (/^(?:cookie2?|host|content-length|origin|referer|connection|proxy-.*|sec-.*)$/i.test(name)) return;
      r.headers.append(name,value);
    }
    getResponseHeader(name) {
      const r = records.get(this);
      return r ? new Headers(r.response?.headers || {}).get(name) : super.getResponseHeader(name);
    }
    getAllResponseHeaders() {
      const r = records.get(this);
      return r ? Array.from(new Headers(r.response?.headers || {}), ([k,v]) => k + ": " + v + "\r\n").join("") : super.getAllResponseHeaders();
    }
    send(value = null) {
      const r = records.get(this);
      if (!r) return super.send(value);
      if (r.readyState !== 1 || state.disposed) throw new win.DOMException("Not opened", "InvalidStateError");
      if (this.timeout || this.responseType || this.withCredentials) fail("UNSUPPORTED_SYNC_XHR_OPTIONS");
      let body = null, encoding = null;
      if (!["GET","HEAD"].includes(r.method) && value != null) {
        if (value instanceof win.FormData) {
          const boundary = "specdrive-" + require("node:crypto").randomBytes(24).toString("hex");
          const chunks = [];
          for (const [name, field] of value.entries()) {
            if (typeof field !== "string") fail("UNSUPPORTED_SYNC_XHR_FILE");
            const escaped = String(name).replace(/\r/g,"%0D").replace(/\n/g,"%0A").replace(/"/g,"%22");
            chunks.push("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + escaped + "\"\r\n\r\n" + field.replace(/\r\n|\r|\n/g,"\r\n") + "\r\n");
          }
          chunks.push("--" + boundary + "--\r\n");
          const raw = Buffer.from(chunks.join(""));
          if (raw.length > forms.MAX_UPLOAD) fail("SYNC_XHR_BODY_LIMIT");
          body = raw.toString("base64"); encoding = "base64";
          if (r.headers.has("content-type")) fail("UNSUPPORTED_SYNC_XHR_CUSTOM_MULTIPART");
          r.headers.set("content-type","multipart/form-data; boundary=" + boundary);
        } else if (value instanceof win.URLSearchParams) {
          body = value.toString();
          if (!r.headers.has("content-type")) r.headers.set("content-type","application/x-www-form-urlencoded;charset=UTF-8");
        } else if (typeof value === "string" && /^application\/json(?:;|$)/i.test(r.headers.get("content-type") || "")) body = value;
        else fail("UNSUPPORTED_SYNC_XHR_BODY");
        if (Buffer.byteLength(body) > 12 * 1024 * 1024) fail("SYNC_XHR_BODY_LIMIT");
      }
      try {
        r.response = syncRackRequest(r.url,r.method,Object.fromEntries(r.headers),body,encoding);
        if (typeof r.response.websocket_cookie === "string") state.websocketCookie = r.response.websocket_cookie;
      } catch (error) {
        r.readyState = 4;
        // Report bounded transport categories, never request data or server exception text.
        const code = ["EAGAIN","EBADF","EPIPE","EINTR"].includes(error.code) ? error.code :
          ["Sync Rack channel closed","Sync response limit exceeded","Sync Rack request failed"].includes(error.message) ? error.message : "unknown";
        throw new win.DOMException("Network error (Rack sync: " + code + ")", "NetworkError");
      }
      r.readyState = 4;
      this.dispatchEvent(new win.Event("readystatechange"));
      this.dispatchEvent(new win.ProgressEvent("load"));
      this.dispatchEvent(new win.ProgressEvent("loadend"));
    }
    abort() { if (records.has(this)) fail("UNSUPPORTED_SYNC_XHR_ABORT"); return super.abort(); }
  }
  win.XMLHttpRequest = RackXHR;
}
// DOM event listeners need the document's own AbortSignal. Adapt only at
// the Node Request boundary, keeping the DOM constructors untouched.
function bridgeAbortSignal(win, signal) {
  if (signal == null || signal instanceof globalThis.AbortSignal) return null;
  if (!win.AbortSignal || !(signal instanceof win.AbortSignal)) return null;
  const controller = new globalThis.AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return { signal: controller.signal, cleanup: () => signal.removeEventListener("abort", abort) };
}
function installBridge(win, state) {
  forms.installFormData(win);
  if (state.xhrProfile === "rack-sync-text") installSyncXHR(win, state);
  win.Headers = globalThis.Headers;
  win.Request = globalThis.Request;
  win.Response = globalThis.Response;
  win.fetch = async (input, init = {}) => {
    if (state.disposed) throw new Error("Document disposed");
    state.fetches += 1; state.activity += 1;
    let bridgedSignal;
    try {
    const options = { ...init };
    bridgedSignal = bridgeAbortSignal(win, options.signal);
    if (bridgedSignal) options.signal = bridgedSignal.signal;
    options.signal?.throwIfAborted?.();
    if (options.body instanceof win.URLSearchParams) {
      options.body = new URLSearchParams(options.body.toString());
    }
    if (win.FormData && options.body instanceof win.FormData) options.body = await forms.nodeFormData(win, options.body);
    const req = input instanceof Request ? new Request(input, options) : new Request(new URL(typeof input === "string" ? input : input.url || input.href, win.location.href), options);
    req.signal.throwIfAborted();
    if (req.url.startsWith("blob:") && state.fetchBlobURL) return await state.fetchBlobURL(req);
    let body = null, encoding = null;
    if (!["GET", "HEAD"].includes(req.method)) {
      if ((req.headers.get("content-type") || "").startsWith("multipart/form-data;")) {
        const buffer = Buffer.from(await req.arrayBuffer());
        if (buffer.length > forms.MAX_UPLOAD + 65536) throw new Error("Multipart body limit exceeded");
        body = buffer.toString("base64");
        encoding = "base64";
      } else body = await req.text();
    }
    req.signal.throwIfAborted();
    if (state.disposed) throw new Error("Document disposed");
    const reply = await rackRequest(req.url, req.method, Object.fromEntries(req.headers), body, req.redirect, encoding);
    if (state.websocketAuth && typeof reply.websocket_cookie === "string") state.websocketCookie = reply.websocket_cookie;
    // Rack requests already dispatched cannot be rolled back by aborting fetch.
    // Do not expose their response to an aborted caller.
    req.signal.throwIfAborted();
    const response = new Response(req.method === "HEAD" || [204, 205, 304].includes(reply.status) ? null : reply.body, { status: reply.status, headers: reply.headers });
    Object.defineProperty(response, "url", { value: reply.url });
    Object.defineProperty(response, "redirected", { value: Boolean(reply.redirected) });
    return response;
    } finally {
      bridgedSignal?.cleanup();
      state.fetches -= 1; state.activity += 1;
    }
  };
  if (!win.IntersectionObserver) win.IntersectionObserver = class {
    observe() {} unobserve() {} disconnect() {}
  };
  if (!win.CSS) win.CSS = {};
  if (!win.CSS.escape) win.CSS.escape = value => String(value).replace(/[^a-zA-Z0-9_-]/g, c => "\\" + c);
  if (!win.requestAnimationFrame) win.requestAnimationFrame = callback => win.setTimeout(() => callback(Date.now()), 0);
  if (!win.cancelAnimationFrame) win.cancelAnimationFrame = id => win.clearTimeout(id);
}

// A layout-free document is always at the origin. Support the ordinary
// Turbo scroll-to-top request without claiming viewport or geometry parity.
function installOriginScroll(win) {
  const scrollToOrigin = (first, second) => {
    const options = first !== null && typeof first === "object" ? first : null;
    const x = Number((options ? options.left : first) ?? 0);
    const y = Number((options ? options.top : second) ?? 0);
    const behavior = options?.behavior ?? "auto";
    if (x !== 0 || y !== 0 || !["auto", "instant"].includes(behavior)) {
      throw new Error("UNSUPPORTED_SCROLL: jsdom bridge supports immediate scroll to origin only");
    }
  };
  win.scrollTo = scrollToOrigin;
  win.scroll = scrollToOrigin;
}

// A scoped decision, not an interactive browser modal. Never auto-accept.
function installConfirm(win) {
  win.confirm = value => {
    const text = value === undefined ? "" : String(value);
    if (!confirmScope) {
      reportJavaScript(new Error("UNEXPECTED_CONFIRM: use a scoped Capybara confirm handler"), "window.confirm");
      return false;
    }
    if (confirmScope.result) {
      reportJavaScript(new Error("UNEXPECTED_CONFIRM: multiple dialogs in one scope"), "window.confirm");
      return false;
    }
    const matched = confirmScope.text === null || text.includes(confirmScope.text);
    confirmScope.result = { text, matched };
    return matched && confirmScope.accept;
  };
}

function prepareWindow(win, bridge, state) {
  if (state.storageProfile === "session-origin") restoreNavigationStorage(win);
  installErrorCapture(win);
  installConfirm(win);
  if (["static-desktop", "static-desktop-non-touch"].includes(state.mediaProfile)) installStaticMedia(win, { nonTouch: state.mediaProfile === "static-desktop-non-touch" });
  if (["logical", "logical-element-scroll", "logical-element-scroll-smooth-intent"].includes(state.domProfile)) installLogicalDOM(win, state);
  if (state.rangeGeometry === "empty-layout") installEmptyRangeGeometry(win);
  if (state.rangeGeometry === "logical-caret") installLogicalCaretGeometry(win);
  if (state.clipboardProfile === "synthetic-text") forms.installSyntheticClipboard(win);
  if (["fullscreen-detection", "fullscreen-detection-dialogs", "fullscreen-detection-dialogs-scroll-intent", "fullscreen-detection-dialogs-scroll-intent-native-form"].includes(state.domProfile)) installFullscreenDetection(win);
  if (["fullscreen-detection-dialogs", "fullscreen-detection-dialogs-scroll-intent", "fullscreen-detection-dialogs-scroll-intent-native-form"].includes(state.domProfile)) installDialogs(win);
  // Record smooth scroll requests only; never synthesize animation or scroll completion.
  if (["fullscreen-detection-dialogs-scroll-intent", "fullscreen-detection-dialogs-scroll-intent-native-form"].includes(state.domProfile)) installScrollIntent(win, state, { allowSmoothIntent: true });
  if (bridge) {
    installBridge(win, state);
    if (state.domProfile === "fullscreen-detection-dialogs-scroll-intent-native-form") {
      forms.installNativeFormNavigation(win, state, engine);
      forms.installBlobURLs(win, state);
    }
    if ((engine === "jsdom" || engine === "jsdom31") && !["logical-element-scroll", "logical-element-scroll-smooth-intent"].includes(state.domProfile)) installOriginScroll(win);
    if (state.websocketUrl && typeof win.WebSocket !== "function") throw new Error("UNSUPPORTED_WEBSOCKET_ENGINE");
    if (typeof win.WebSocket === "function") installWebSocket(win, state);
  }
  if (state.documentPreloadProfile === "push-fixture-cdp") installPreloadFixtures(win);
  if (state.formProfile === "face-proxy") state.disposeFormProfile = require("./element_internals.cjs").installFormInternalsPrototype(win);
  if (state.mode === "virtual") state.clock = new VirtualClock(win, state.epoch);
  if (state.observerProfile !== "off" && state.observerProfile) installObservers(win, state);
  // Observe before application scripts, including parser-time DOM changes.
  if (state.tracked || state.clock) {
    state.observer = new win.MutationObserver(() => { state.activity += 1; });
    state.observer.observe(win.document, { subtree: true, childList: true, characterData: true, attributes: true });
  }
}

function budget() {
  return { callbacks: 0, deadline: performance.now() + 3000 };
}

function ensureBudget(b) {
  if (performance.now() >= b.deadline) throw new Error("Settling deadline exceeded");
}

async function drainDue(state, b) {
  let timer;
  while (state.clock && (timer = state.clock.next()) && timer.due <= state.clock.now) {
    ensureBudget(b);
    if (++b.callbacks > 1000) throw new Error("Virtual timer callback limit exceeded");
    try { state.clock.fire(timer); }
    catch (error) { reportJavaScript(error, "virtual.timer"); }
    await turn();
    checkJavaScript();
  }
}

async function settle(state, b = budget()) {
  if (!state) throw new Error("No document mounted");
  let quiet = 0;
  while (quiet < 3) {
    ensureBudget(b);
    const activity = state.activity;
    await drainDue(state, b);
    await turn();
    checkJavaScript();
    const due = state.clock?.next();
    const busy = state.fetches > 0 || (due && due.due <= state.clock.now);
    quiet = !busy && activity === state.activity ? quiet + 1 : 0;
    if (state.fetches > 0) await pause();
  }
  return true;
}

async function advance(state, milliseconds, b = budget()) {
  if (!state?.clock) throw new Error("Virtual clock is not enabled");
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0 || !Number.isSafeInteger(state.clock.now + milliseconds)) throw new Error("Invalid time advance");
  const target = state.clock.now + milliseconds;
  await settle(state, b);
  let next;
  while ((next = state.clock.next()) && next.due <= target) {
    state.clock.now = next.due;
    await settle(state, b);
  }
  state.clock.now = target;
  await settle(state, b);
  return true;
}

async function waitVirtual(message) {
  const state = pageState;
  const b = budget();
  const duration = Math.round(message.timeout * 1000);
  if (!Number.isSafeInteger(duration) || duration < 0) throw new Error("Invalid wait timeout");
  const target = state.clock.now + duration;
  await settle(state, b);
  for (;;) {
    checkJavaScript();
    const actual = window.document.querySelector(message.selector)?.textContent;
    if (actual === message.expected) return true;
    const next = state.clock.next();
    if (next && next.due <= target) {
      state.clock.now = next.due;
      await settle(state, b);
    } else {
      state.clock.now = target;
      await settle(state, b);
      if (window.document.querySelector(message.selector)?.textContent === message.expected) return true;
      throw new Error("Timed out waiting for " + message.selector + " in virtual time");
    }
  }
}

async function boot() {
  if (engine === "jsdom" || engine === "jsdom31") {
    const { JSDOM, VirtualConsole } = require(engine);
    assetParser = JSDOM;
    assetVirtualConsole = VirtualConsole;
    createWindow = (html, url, bridge, compiledBundle, state) => {
      const virtualConsole = new VirtualConsole();
      virtualConsole.on("jsdomError", error => reportJavaScript(error.cause || error.detail || error, "jsdom"));
      const dom = new JSDOM(html, { runScripts: "dangerously", url, virtualConsole, pretendToBeVisual: true, beforeParse: win => prepareWindow(win, bridge, state) });
      if (compiledBundle) {
        try { compiledBundle.runInContext(dom.getInternalVMContext()); }
        catch (error) { reportJavaScript(error, "compiled.bundle"); }
      }
      return dom.window;
    };
    closeWindow = win => win.close();
  } else if (engine === "happy-dom") {
    const { Window } = await import("happy-dom");
    createWindow = (html, url, bridge, compiledBundle, state) => {
      const win = new Window({ url, settings: {
        enableJavaScriptEvaluation: true,
        disableJavaScriptFileLoading: true,
        disableCSSFileLoading: true
      } });
      prepareWindow(win, bridge, state);
      win.document.write(html);
      return win;
    };
    closeWindow = win => win.happyDOM.close();
  } else {
    throw new Error("Unsupported DOM engine: " + engine);
  }
}

function element(selector) {
  if (!window) throw new Error("No document mounted");
  const node = window.document.querySelector(selector);
  if (!node) throw new Error("Element not found: " + selector);
  return node;
}

function action(message) {
  switch (message.command) {
    case "send_keys": return forms.sendPageKeys(window, message.keys, pageState?.interactionProfile === "focus-aware", pageState?.mode === "real", pageState?.editorCheckpoint === "rack-requests" ? editingCheckpoint : null);
    case "observer_intersection":
      if (!pageState?.notifyIntersection) throw new Error("Observer profile is disabled");
      return pageState.notifyIntersection(element(message.selector), message.intersecting);
    case "observer_resize":
      if (!pageState?.notifyResize) throw new Error("Manual resize observer profile is disabled");
      return pageState.notifyResize(element(message.selector), message.width, message.height);
    case "logical_scroll_state": return pageState?.logicalScroll?.() ?? null;
    case "check_javascript": checkJavaScript(); return true;
    case "find_handles": return findHandles(message);
    case "node_action": return nodeAction(message);
    case "current_url": return window.location.href;
    case "html": return window.document.documentElement.outerHTML;
    case "click": return forms.activate(element(message.selector), pageState?.interactionProfile === "focus-aware");
    case "fill": {
      const node = element(message.selector);
      node.value = message.value;
      node.dispatchEvent(new window.Event("input", { bubbles: true }));
      node.dispatchEvent(new window.Event("change", { bubbles: true }));
      return true;
    }
    case "text": return element(message.selector).textContent;
    case "count":
      if (!window) throw new Error("No document mounted");
      return window.document.querySelectorAll(message.selector).length;
    case "assert_text": {
      const actual = element(message.selector).textContent;
      if (actual !== message.expected) throw new Error("Expected " + JSON.stringify(message.expected) + ", got " + JSON.stringify(actual));
      return true;
    }
    default: throw new Error("Unknown command: " + message.command);
  }
}

function observeText(message) {
  return new Promise((resolve, reject) => {
    let observer, timer;
    function finish(error) {
      observer?.disconnect();
      clearTimeout(timer);
      errorListeners.delete(check);
      if (error) reject(error); else resolve(true);
    }
    function check() {
      try {
        checkJavaScript();
        if (window.document.querySelector(message.selector)?.textContent === message.expected) finish();
      } catch (error) { finish(error); }
    }
    observer = new window.MutationObserver(check);
    observer.observe(window.document, { subtree: true, childList: true, characterData: true, attributes: true });
    errorListeners.add(check);
    timer = setTimeout(() => {
      try {
        checkJavaScript();
        const actual = window.document.querySelector(message.selector)?.textContent;
        if (actual === message.expected) finish();
        else finish(new Error("Timed out waiting for " + message.selector + ": expected " + JSON.stringify(message.expected) + ", got " + JSON.stringify(actual)));
      } catch (error) { finish(error); }
    }, message.timeout * 1000);
    check();
  });
}

function prepareBundle(message) {
  bundleOutcome = null;
  if (!message.bundle) return { html: message.html };
  const { digest, source, mode } = message.bundle;
  if (!/^[a-f0-9]{64}$/.test(digest) || !["source", "compiled"].includes(mode)) throw new Error("Invalid bundle metadata");
  if (mode === "compiled" && !["jsdom", "jsdom31"].includes(engine)) throw new Error("Compiled bundles require jsdom");
  const endMarker = message.html.lastIndexOf(BUNDLE_MARKER);
  if (endMarker === -1 || !/^\s*<\/body>\s*<\/html>\s*$/i.test(message.html.slice(endMarker + BUNDLE_MARKER.length))) throw new Error("Missing final bundle marker");
  if (source !== null && source !== undefined) {
    if (typeof source !== "string" || Buffer.byteLength(source) > MAX_BUNDLE_BYTES) throw new Error("Invalid bundle size");
    if (createHash("sha256").update(source).digest("hex") !== digest) throw new Error("Bundle digest mismatch");
    // Single-entry cache, bounded by source size and scoped to this worker.
    if (bundleEntry?.digest !== digest || bundleEntry.mode !== mode) {
      const compiled = mode === "compiled" ? new vm.Script(source, { filename: "domstride-bundle-" + digest.slice(0, 12) + ".js" }) : null;
      bundleEntry = { digest, mode, source, compiled };
    }
    bundleOutcome = "miss";
  } else {
    if (!bundleEntry || bundleEntry.digest !== digest || bundleEntry.mode !== mode) throw new Error("Bundle cache miss");
    bundleOutcome = "hit";
  }
  if (mode === "compiled") return { html: message.html, compiled: bundleEntry.compiled };
  // Restore the exact classic script before HTML parsing.
  const insertion = endMarker + BUNDLE_MARKER.indexOf("</script>");
  return { html: message.html.slice(0, insertion) + bundleEntry.source + message.html.slice(insertion) };
}

function scriptValue(value, seen = new Set()) {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object" || seen.has(value)) throw new Error("UNSUPPORTED_SCRIPT_RESULT");
  seen.add(value);
  let result;
  if (Array.isArray(value)) result = Array.from(value, item => scriptValue(item, seen));
  else if (Object.getPrototypeOf(value) === window.Object.prototype || Object.getPrototypeOf(value) === null) {
    result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scriptValue(item, seen)]));
  } else throw new Error("UNSUPPORTED_SCRIPT_RESULT");
  seen.delete(value);
  return result;
}

function scriptCommand(message) {
  if (!window) throw new Error("No document mounted");
  const args = message.arguments.map(arg => arg.kind === "element" ? resolveHandle(arg.handle) : window.JSON.parse(JSON.stringify(arg.value)));
  const source = message.command === "evaluate_script" ? "return (" + message.script.replace(/;\s*$/, "") + "\n);" : message.script;
  let value;
  try { value = window.Function(source).apply(window, args); }
  catch (error) { throw new JavaScriptFailure(error.stack || error.message); }
  if (value && typeof value.then === "function") {
    Promise.resolve(value).catch(() => {});
    throw new Error("UNSUPPORTED_ASYNC_SCRIPT_RESULT");
  }
  return message.command === "evaluate_script" ? scriptValue(value) : true;
}

// Consume the queued navigation only after the triggering command and event
// checkpoint succeed. A failed response is never retried.
async function completeNativeNavigation() {
  const state = pageState;
  if (!state?.nativeNavigation) return;
  const request = state.nativeNavigation;
  state.nativeNavigation = null;
  if (state.fetches || pending.size || confirmScope) throw new Error("UNSUPPORTED_NATIVE_FORM_CONCURRENT_WORK");
  const headers = request.method === "POST" ? {"content-type":"application/x-www-form-urlencoded"} : {};
  const reply = await rackRequest(request.url, request.method, headers, request.body);
  if ([204, 205, 304].includes(reply.status) || !Object.entries(reply.headers).some(([key, value]) => key.toLowerCase() === "content-type" && /^text\/html(?:;|$)/i.test(value))) throw new Error("UNSUPPORTED_NATIVE_FORM_RESPONSE");
  state.disposed = true;
  await execute({ ...state.navigationMount, command: "mount", html: reply.body, url: reply.url, websocket_cookie: reply.websocket_cookie });
  await turn();
  checkJavaScript();
}

// Optional renderer for visual evidence only. It never executes app scripts,
// changes the testing DOM, or connects the application to a second browser.
async function renderSnapshot(full) {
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

async function execute(message) {
  if (message.command === "snapshot_screenshot") return renderSnapshot(message.full === true);
  if (message.command === "memory_state") {
    // Metadata only. No forced GC, snapshots or application data.
    const memory = process.memoryUsage();
    return { pid: process.pid, rss: memory.rss, heapTotal: memory.heapTotal,
      heapUsed: memory.heapUsed, external: memory.external, arrayBuffers: memory.arrayBuffers,
      handles: handles.size, pending_requests: pending.size,
      active_fetches: pageState?.fetches || 0, error_listeners: errorListeners.size,
      has_document: Boolean(window), confirm_armed: Boolean(confirmScope) };
  }
  if (message.command === "reset_document") {
    // Never allow outstanding Rack work or a confirmation to cross test boundaries.
    if (pending.size || pageState?.fetches || confirmScope) throw new Error("UNSAFE_WORKER_RESET: outstanding work");
    if (window) {
      pageState.disposed = true;
      pageState.disposeFormProfile?.();
      pageState.clearBlobURLs?.();
      pageState.closeSockets?.();
      pageState.observer?.disconnect();
      pageState.clock?.timers.clear();
      await closeWindow(window);
    }
    window = undefined;
    pageState = undefined;
    navigationStorage.clear();
    handles.clear();
    identities = new WeakMap();
    bundleEntry = null;
    bundleOutcome = null;
    return true;
  }
  if (message.command === "preload_add" || message.command === "preload_remove") {
    if (documentPreloadProfile !== "push-fixture-cdp") throw new Error("UNSUPPORTED_DOCUMENT_PRELOAD");
    if (message.command === "preload_add") {
      if (typeof message.source !== "string" || Buffer.byteLength(message.source) > 65536 || documentPreloads.size >= 8) throw new Error("UNSUPPORTED_DOCUMENT_PRELOAD_LIMIT");
      const identifier = message.identifier;
      if (typeof identifier !== "string" || !/^[a-f0-9-]{36}$/.test(identifier) || documentPreloads.has(identifier)) throw new Error("UNSUPPORTED_DOCUMENT_PRELOAD_IDENTIFIER");
      documentPreloads.set(identifier, message.source);
      return identifier;
    }
    if (!documentPreloads.delete(message.identifier)) throw new Error("UNSUPPORTED_DOCUMENT_PRELOAD_IDENTIFIER");
    return true;
  }
  if (message.command === "confirm_arm") {
    if (confirmScope) throw new Error("UNSUPPORTED_NESTED_CONFIRM");
    confirmScope = { accept: message.accept, text: message.text, result: null };
    return true;
  }
  if (message.command === "confirm_result") return confirmScope?.result ?? null;
  if (message.command === "confirm_clear") { confirmScope = null; return true; }
  if (["execute_script", "evaluate_script"].includes(message.command)) return scriptCommand(message);
  if (message.command === "mount") {
    let phaseStart = performance.now();
    const mark = name => {
      if (commandPhases) commandPhases[name] = performance.now() - phaseStart;
      phaseStart = performance.now();
    };
    const prepared = prepareBundle(message);
    mark("mount.bundle_prepare");
    let moduleCode;
    let websocketCookie = message.websocket_cookie;
    if (message.assets === "bundle" && message.bridge) {
      const { prepareAssets } = require("./assets.cjs");
      const resolved = await prepareAssets(prepared.html, message.url, async url => {
        const reply = await rackRequest(url, "GET");
        if (typeof reply.websocket_cookie === "string") websocketCookie = reply.websocket_cookie;
        return reply;
      }, message.asset_warnings, commandPhases, assetParser, assetVirtualConsole, message.stylesheet_profile, message.import_timing);
      prepared.html = resolved.html;
      moduleCode = resolved.moduleCode;
      importmapOutcome = resolved.importmapCache;
    }
    mark("mount.assets_total");
    if (window) {
      if (pageState?.storageProfile === "session-origin" && message.storage_profile === "session-origin") captureNavigationStorage(window);
      else navigationStorage.clear();
      pageState?.disposeFormProfile?.();
      pageState?.clearBlobURLs?.();
      if (pageState?.clearBlobURLs) pageState.disposed = true;
      pageState?.closeSockets?.();
      pageState?.observer?.disconnect();
      pageState?.clock?.timers.clear();
      await closeWindow(window);
    }
    mark("mount.close_previous");
    handles.clear(); identities = new WeakMap();
    pageState = { mode: message.clock || "real", tracked: message.settling === "tracked", epoch: message.clock_epoch_ms, websocketUrl: message.websocket_url, websocketAuth: message.websocket_auth, websocketPathMode: message.websocket_path_mode, websocketCookie, mediaProfile: message.media_profile, domProfile: message.dom_profile, observerProfile: message.observer_profile, formProfile: message.form_profile, interactionProfile: message.interaction_profile, editorCheckpoint: message.editor_checkpoint, rangeGeometry: message.range_geometry, clipboardProfile: message.clipboard_profile, storageProfile: message.storage_profile, xhrProfile: message.xhr_profile, documentPreloadProfile: message.document_preload_profile, screenshotProfile: message.screenshot_profile, fetches: 0, activity: 0 };
    if (pageState.domProfile === "fullscreen-detection-dialogs-scroll-intent-native-form") {
      if (!message.bridge || message.clock === "virtual" || message.bundle) throw new Error("UNSUPPORTED_NATIVE_FORM_MOUNT");
      const { html, bundle, ...options } = message;
      pageState.navigationMount = options;
    }
    window = createWindow(prepared.html, message.url || "https://example.test/", message.bridge, prepared.compiled, pageState);
    mark("mount.create_window");
    if (moduleCode) {
      try { window.eval(moduleCode); }
      catch (error) { reportJavaScript(error, "module.bundle"); }
    }
    mark("mount.evaluate_modules");
    return true;
  }
  if (message.command === "websocket_state") return { count: pageState?.sockets?.size || 0, open: Array.from(pageState?.sockets || []).filter(socket => socket.readyState === 1).length };
  if (message.command === "settle") return settle(pageState);
  if (message.command === "advance_time") return advance(pageState, message.milliseconds);
  if (message.command === "clock_state") return pageState?.clock ? { now_ms: pageState.clock.now, epoch_ms: pageState.clock.epoch, pending_timers: pageState.clock.timers.size } : null;
  if (message.command === "wait_for_text") {
    if (pageState?.clock) return waitVirtual(message);
    if (message.strategy === "observer") return observeText(message);
    if (message.strategy !== "poll") throw new Error("Unsupported wait strategy: " + message.strategy);
    const deadline = Date.now() + message.timeout * 1000;
    let actual;
    do {
      checkJavaScript();
      actual = window.document.querySelector(message.selector)?.textContent;
      if (actual === message.expected) return true;
      await new Promise(resolve => setTimeout(resolve, 5));
    } while (Date.now() < deadline);
    throw new Error("Timed out waiting for " + message.selector + ": expected " + JSON.stringify(message.expected) + ", got " + JSON.stringify(actual));
  }
  if (message.command === "batch") {
    for (const [index, command] of message.commands.entries()) {
      try {
        await action(command);
        if (message.settling === "tracked") await settle(pageState);
        checkJavaScript();
      } catch (error) {
        const ErrorClass = error instanceof JavaScriptFailure ? JavaScriptFailure : Error;
        throw new ErrorClass("Batch command " + index + ": " + error.message);
      }
    }
    return true;
  }
  return action(message);
}

// Structural paths identify the actual target, never the user-supplied selector or value.
function recordingPath(node) {
  if (!node || !node.isConnected || node.ownerDocument !== window?.document) return null;
  const path = [];
  while (node !== window.document.documentElement) {
    if (!node.parentElement) return null;
    path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
    node = node.parentElement;
  }
  return path;
}
function recordingTarget(message) {
  try {
    if (message.command === "node_action") return resolveHandle(message.handle);
    if (message.command === "send_keys") return window?.document.activeElement;
    if (message.command === "find_handles" && message.kind_of_query === "css") {
      const root = message.root ? resolveHandle(message.root) : window?.document;
      const matches = root?.querySelectorAll(message.query);
      if (matches?.length === 1) return matches[0];
      return null;
    }
    if (message.selector) return window?.document.querySelector(message.selector);
  } catch (_) {}
  return null;
}
function recordingSnapshot(enabled) {
  if (!enabled || !window?.document.documentElement) return null;
  // Raw HTML is data, not executable replay. It can contain sensitive application content.
  const original = window.document.documentElement;
  const copy = original.cloneNode(true);
  const controls = original.querySelectorAll("input, textarea, select");
  const clones = copy.querySelectorAll("input, textarea, select");
  for (let i = 0; i < controls.length; i++) {
    const node = controls[i], clone = clones[i];
    if (node.tagName === "INPUT") {
      if (["password", "file", "hidden"].includes(node.type)) clone.removeAttribute("value");
      else clone.setAttribute("value", node.value);
      if (["checkbox", "radio"].includes(node.type)) {
        if (node.checked) clone.setAttribute("checked", ""); else clone.removeAttribute("checked");
      }
    } else if (node.tagName === "TEXTAREA") clone.textContent = node.value;
    else {
      const options = node.querySelectorAll("option"), copies = clone.querySelectorAll("option");
      for (let j = 0; j < options.length; j++) {
        if (options[j].selected) copies[j].setAttribute("selected", ""); else copies[j].removeAttribute("selected");
      }
    }
  }
  const body = original.querySelector("body");
  if (!body) return { omitted: "no_body" };
  const html = copy.querySelector("body").innerHTML;
  return Buffer.byteLength(html, "utf8") <= 256 * 1024 ? { html, body_path: recordingPath(body) } : { omitted: "size_limit" };
}
// Only bounded structural metadata: no attribute values, names, text or selectors.
function recordingIdentity(message, node) {
  if (!node || node.nodeType !== 1 || !node.isConnected || node.ownerDocument !== window?.document) return null;
  const handleAction = message.command === "node_action" &&
    ["click", "set", "select_option", "unselect_option", "send_keys", "attach_files"].includes(message.operation);
  const selectorAction = ["click", "fill"].includes(message.command);
  if (!handleAction && !selectorAction) return null;
  const tag = String(node.localName || "").toLowerCase();
  const knownTags = ["input", "textarea", "select", "option", "button", "a", "label", "form", "div", "span"];
  const knownTypes = ["text", "password", "checkbox", "radio", "file", "hidden", "submit", "button", "reset", "email", "number", "search", "tel", "url", "date", "datetime-local", "time", "month", "week", "color", "range", "image"];
  const inputType = tag === "input" ? String(node.type).toLowerCase() : null;
  return {
    version: 1,
    basis: handleAction ? "resolved_handle" : "selector_match",
    tag: knownTags.includes(tag) ? tag : "other",
    input_type: inputType === null ? null : knownTypes.includes(inputType) ? inputType : "other",
    hints: {
      id: node.hasAttribute("id"),
      name: node.hasAttribute("name"),
      native_label: typeof node.labels?.length === "number" ? node.labels.length > 0 : null,
      aria_label: node.hasAttribute("aria-label"),
      aria_labelledby: node.hasAttribute("aria-labelledby"),
      role: node.hasAttribute("role"),
      test_id: node.hasAttribute("data-testid")
    }
  };
}
function startRecording(message) {
  if (!message.record_event) return null;
  try {
    const target = recordingTarget(message);
    return { target, before: { target_path: recordingPath(target), target_identity: recordingIdentity(message, target),
      snapshot: recordingSnapshot(message.record_html && target !== null) } };
  } catch (_) { return null; }
}
function finishRecording(message, recording) {
  if (!recording) return {};
  try {
    return { recording: { before: recording.before,
      after: { target_path: recordingPath(recording.target), target_identity: recordingIdentity(message, recording.target), snapshot: recordingSnapshot(message.record_html) } } };
  } catch (_) { return { recording: { omitted: "capture_failed" } }; }
}

async function main() {
  const bootStart = performance.now();
  await boot();
  bootMs = performance.now() - bootStart;
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let queue = Promise.resolve();
  lines.on("line", line => {
    let message;
    try { message = JSON.parse(line); } catch (error) { send({ ok: false, error: error.message }); return; }
    if (message.kind === "response") {
      const task = pending.get(message.request_id);
      if (task) {
        pending.delete(message.request_id);
        if (message.ok) task.resolve(message); else task.reject(new Error(message.error));
      }
      return;
    }
    queue = queue.then(async () => {
      bundleOutcome = null;
      importmapOutcome = null;
      const start = message.profile ? performance.now() : null;
      commandPhases = message.profile ? {} : null;
      const timing = () => {
        if (start === null) return {};
        if (!bootReported) {
          commandPhases["worker.boot_engine"] = bootMs;
          bootReported = true;
        }
        return { worker_ms: performance.now() - start, phases_ms: commandPhases };
      };
      const recording = startRecording(message);
      try {
        checkJavaScript();
        const navState = pageState;
        if (navState?.navigationMount) navState.acceptNavigation = ["click", "send_keys", "execute_script", "evaluate_script"].includes(message.command) || (message.command === "node_action" && ["click", "send_keys"].includes(message.operation));
        const value = await execute(message);
        // One event-loop checkpoint, not a deterministic timer/network drain.
        const mutating = ["mount", "click", "fill", "send_keys", "observer_intersection", "observer_resize", "execute_script", "evaluate_script"].includes(message.command) || (message.command === "node_action" && ["click", "set", "select_option", "unselect_option", "send_keys", "attach_files"].includes(message.operation));
        if (message.settling === "tracked" && mutating) await settle(pageState);
        else await turn();
        if (navState) navState.acceptNavigation = false;
        checkJavaScript();
        await completeNativeNavigation();
        send({ id: message.id, ok: true, value, ...(bundleOutcome ? { bundle_cache: bundleOutcome } : {}), ...(importmapOutcome ? { importmap_cache: importmapOutcome } : {}), ...timing(), ...finishRecording(message, recording) });
      } catch (error) {
        if (pageState) { pageState.acceptNavigation = false; pageState.nativeNavigation = null; }
        // Prefer a captured JavaScript exception over a generic action failure.
        if (javascriptErrors.length) {
          try { checkJavaScript(); } catch (captured) { error = captured; }
        }
        send({ id: message.id, ok: false, error: error.message, error_type: error instanceof JavaScriptFailure ? "javascript" : "command", ...timing(), ...finishRecording(message, recording) });
      }
    });
  });
  await new Promise(resolve => lines.on("close", resolve));
  await queue;
  if (window) { pageState?.disposeFormProfile?.(); pageState?.clearBlobURLs?.(); pageState?.closeSockets?.(); pageState?.observer?.disconnect(); pageState?.clock?.timers.clear(); await closeWindow(window); }
}
main().catch(error => { process.stderr.write(error.stack + "\n"); process.exitCode = 1; });
