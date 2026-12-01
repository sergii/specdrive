// Logical DOM state only. No rendering, hit testing, modal inertness or layout geometry.
function installVisibility(win) {
  if (typeof win.Element.prototype.checkVisibility === "function") return;
  Object.defineProperty(win.Element.prototype, "checkVisibility", {
    configurable: true, writable: true,
    value: function(options = {}) {
      if (!this.isConnected) return false;
      if (options.contentVisibilityAuto) throw new Error("UNSUPPORTED_CONTENT_VISIBILITY_AUTO");
      const target = win.getComputedStyle(this);
      if (target.display === "contents") return false;
      if ((options.visibilityProperty || options.checkVisibilityCSS) && ["hidden", "collapse"].includes(target.visibility)) return false;
      for (let node = this; node; node = node.parentElement) {
        const style = win.getComputedStyle(node);
        if (style.display === "none" || node.hasAttribute("hidden")) return false;
        if (node !== this && style.contentVisibility === "hidden") return false;
        if ((options.opacityProperty || options.checkOpacity) && style.opacity !== "" && Number(style.opacity) === 0) return false;
      }
      return true;
    }
  });
}

function installDialogs(win) {
  const prototype = win.HTMLDialogElement?.prototype;
  if (!prototype) throw new Error("UNSUPPORTED_DIALOG_ELEMENT");
  const names = ["show", "showModal", "close"];
  if (names.every(name => typeof prototype[name] === "function")) return;
  if (names.some(name => typeof prototype[name] === "function")) throw new Error("UNSUPPORTED_PARTIAL_DIALOG_IMPLEMENTATION");
  const modals = new WeakSet();
  if (!("returnValue" in prototype)) {
    const values = new WeakMap();
    Object.defineProperty(prototype, "returnValue", {
      configurable: true, get() { return values.get(this) ?? ""; },
      set(value) { values.set(this, String(value)); }
    });
  }
  function open(dialog, modal) {
    if (dialog.open) {
      if (modals.has(dialog) !== modal) throw new win.DOMException("Dialog is already open in another mode", "InvalidStateError");
      return;
    }
    if (modal && !dialog.isConnected) throw new win.DOMException("Dialog is not connected", "InvalidStateError");
    dialog.open = true;
    if (modal) modals.add(dialog); else modals.delete(dialog);
  }
  Object.defineProperties(prototype, {
    show: { configurable: true, writable: true, value() { open(this, false); } },
    showModal: { configurable: true, writable: true, value() { open(this, true); } },
    close: { configurable: true, writable: true, value(returnValue) {
      if (!this.open) return;
      if (arguments.length && returnValue !== undefined) this.returnValue = returnValue;
      this.open = false;
      modals.delete(this);
      win.setTimeout(() => this.dispatchEvent(new win.Event("close")), 0);
    } }
  });
}

// jsdom's Window scroll methods are unimplemented. Model requested offsets,
// without claiming actual scroll range, layout, animation or intersection.
function installScroll(win) {
  let x = 0, y = 0, pending = false;
  const number = value => {
    const converted = Number(value);
    return Number.isFinite(converted) ? converted : 0;
  };
  function move(relative, first, second) {
    const options = first !== null && typeof first === "object" ? first : { left: first, top: second };
    if (options.behavior && !["auto", "instant", "smooth"].includes(options.behavior)) throw new TypeError("Invalid scroll behavior");
    if (options.behavior === "smooth") throw new Error("UNSUPPORTED_SMOOTH_SCROLL");
    const nextX = Math.max(0, options.left === undefined ? x : (relative ? x : 0) + number(options.left));
    const nextY = Math.max(0, options.top === undefined ? y : (relative ? y : 0) + number(options.top));
    if (nextX === x && nextY === y) return;
    x = nextX; y = nextY;
    if (!pending) {
      pending = true;
      win.setTimeout(() => {
        pending = false;
        win.document.dispatchEvent(new win.Event("scroll", { bubbles: true }));
      }, 0);
    }
  }
  Object.defineProperties(win, {
    scrollX: { configurable: true, get: () => x },
    pageXOffset: { configurable: true, get: () => x },
    scrollY: { configurable: true, get: () => y },
    pageYOffset: { configurable: true, get: () => y }
  });
  win.scroll = win.scrollTo = (first, second) => move(false, first, second);
  win.scrollBy = (first, second) => move(true, first, second);
  return move;
}

// Explicit logical offsets, not measured scroll range or physical geometry.
// Nonnegative LTR/top-to-bottom coordinates only; no scroll animation.
function installElementScroll(win, state, moveWindow) {
  const proto = win.Element.prototype;
  const positions = new WeakMap();
  // In standards mode the root element aliases the window scroll state.
  // Quirks-mode body/root rules are not modeled.
  const isRoot = node => win.document.compatMode === "CSS1Compat" &&
    node === win.document.documentElement;
  const position = node => {
    if (!(node instanceof win.Element)) throw new TypeError("Expected Element");
    if (!positions.has(node)) positions.set(node, { x: 0, y: 0, pending: false });
    return positions.get(node);
  };
  const number = value => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };
  function move(node, relative, first, second) {
    const p = position(node);
    const options = first !== null && typeof first === "object" ? first : {left:first, top:second};
    const behavior = options.behavior ?? "auto";
    if (!["auto","instant","smooth"].includes(behavior)) throw new TypeError("Invalid scroll behavior");
    if (behavior === "smooth") throw new Error("UNSUPPORTED_SMOOTH_SCROLL");
    if (!node.isConnected) return;
    if (win.document.compatMode !== "CSS1Compat" &&
        (node === win.document.documentElement || node === win.document.body)) {
      throw new Error("UNSUPPORTED_QUIRKS_ROOT_SCROLL");
    }
    const css = win.getComputedStyle(node);
    if (css.direction === "rtl" || (css.writingMode && css.writingMode !== "horizontal-tb")) {
      throw new Error("UNSUPPORTED_ELEMENT_SCROLL_DIRECTION");
    }
    if (isRoot(node)) return moveWindow(relative, first, second);
    const x = options.left === undefined ? p.x : Math.max(0, (relative ? p.x : 0) + number(options.left));
    const y = options.top === undefined ? p.y : Math.max(0, (relative ? p.y : 0) + number(options.top));
    if (x === p.x && y === p.y) return;
    p.x = x;
    p.y = y;
    if (!p.pending) {
      p.pending = true;
      win.setTimeout(() => {
        p.pending = false;
        if (!node.isConnected || state.disposed) return;
        state.activity += 1;
        node.dispatchEvent(new win.Event("scroll", { bubbles: false, cancelable: false }));
      }, 0);
    }
  }
  // The prototype is scoped to this document's realm; never patch a real browser.
  const absolute = function(first, second) { move(this, false, first, second); };
  Object.defineProperties(proto, {
    scroll: { configurable:true, writable:true, value:absolute },
    scrollTo: { configurable:true, writable:true, value:absolute },
    scrollBy: { configurable:true, writable:true, value:function(first, second) { move(this,true,first,second); } },
    scrollLeft: { configurable:true, get:function() { return isRoot(this) ? win.scrollX : position(this).x; }, set:function(value) { move(this,false,{left:value}); } },
    scrollTop: { configurable:true, get:function() { return isRoot(this) ? win.scrollY : position(this).y; }, set:function(value) { move(this,false,{top:value}); } }
  });
}

// Scroll intent is observable, not a fabricated physical position.
function installScrollIntent(win, state, { allowSmoothIntent = false } = {}) {
  let latest = null;
  state.logicalScroll = () => latest;
  if (typeof win.Element.prototype.scrollIntoView === "function") return;
  Object.defineProperty(win.Element.prototype, "scrollIntoView", {
    configurable: true, writable: true,
    value(options = {}) {
      if (!this.isConnected) return;
      if (typeof options === "boolean") options = { block: options ? "start" : "end" };
      const block = options.block ?? "start", inline = options.inline ?? "nearest", behavior = options.behavior ?? "auto";
      if (![block, inline].every(value => ["start","center","end","nearest"].includes(value))) throw new TypeError("Invalid scroll alignment");
      if (!["auto","instant","smooth"].includes(behavior)) throw new TypeError("Invalid scroll behavior");
      if (behavior === "smooth" && !allowSmoothIntent) throw new Error("UNSUPPORTED_SMOOTH_SCROLL");
      const path = [];
      for (let node = this; node.parentElement; node = node.parentElement)
        path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
      latest = { target_path: path, block, inline, behavior };
    }
  });
}

// A document with no layout has no range boxes. This opt-in model returns
// an empty result, never an estimated caret position or text geometry.
function installEmptyRangeGeometry(win) {
  const proto = win.Range.prototype;
  const names = ["getClientRects", "getBoundingClientRect"];
  if (names.every(name => typeof proto[name] === "function")) return;
  if (names.some(name => name in proto)) throw new Error("UNSUPPORTED_PARTIAL_RANGE_GEOMETRY");
  // collapsed is inherited from AbstractRange; use a Range-only native
  // getter so StaticRange and forged receivers are rejected as well.
  const validateRange = Object.getOwnPropertyDescriptor(proto, "commonAncestorContainer")?.get;
  if (typeof validateRange !== "function") throw new Error("UNSUPPORTED_RANGE_RECEIVER_VALIDATION");
  Object.defineProperties(proto, {
    getClientRects: { configurable:true, writable:true, value:function() {
      validateRange.call(this); // Validate the native Range receiver.
      // Empty list-like object, not a native DOMRectList brand.
      return Object.freeze({length:0,item() {return null;},*[Symbol.iterator]() {}});
    }},
    getBoundingClientRect: { configurable:true, writable:true, value:function() {
      validateRange.call(this);
      return new win.DOMRect(0,0,0,0);
    }}
  });
}

// Opt-in synthetic caret coordinates in a logical text plane, not viewport layout.
// Preserve native geometry, noncollapsed ranges and non-editing ranges.
// No application-specific selectors, events, or DOM mutation.
function installLogicalCaretGeometry(win) {
  installEmptyRangeGeometry(win);
  const proto = win.Range.prototype;
  const original = proto.getBoundingClientRect;
  const originalList = proto.getClientRects;
  function caretRect(range) {
    const native = original.call(range); // Preserve native receiver validation.
    if (native.width !== 0 || native.height !== 0 || native.x !== 0 || native.y !== 0 || !range.collapsed) return null;
    const host = win.document.activeElement;
    if (!host?.isConnected || !host.matches('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]')) return null;
    const start = range.startContainer;
    if (!host.contains(start)) return null;
    const element = start.nodeType === win.Node.ELEMENT_NODE ? start : start.parentElement;
    if (!element || element.closest('[contenteditable="false"],[hidden],[inert]')) return null;
    for (let node = element; node; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return null;
    }
    // Range.toString() represents logical text, not rendered line wrapping.
    const prefix = win.document.createRange();
    prefix.selectNodeContents(host);
    prefix.setEnd(start, range.startOffset);
    const lines = prefix.toString().split("\n");
    const column = Array.from(lines[lines.length - 1]).length;
    return new win.DOMRect(1 + 8 * column, 1 + 16 * (lines.length - 1), 0, 16);
  }
  Object.defineProperties(proto, {
    getBoundingClientRect: { configurable:true, writable:true, value:function() {
      return caretRect(this) || original.call(this);
    }},
    getClientRects: { configurable:true, writable:true, value:function() {
      const rect = caretRect(this);
      if (!rect) return originalList.call(this);
      return Object.freeze({0:rect,length:1,item(index) {return Number(index) === 0 ? rect : null;},*[Symbol.iterator]() {yield rect;}});
    }}
  });
}

function installLogicalDOM(win, state) {
  installVisibility(win);
  installDialogs(win);
  const moveWindow = installScroll(win);
  installScrollIntent(win, state, { allowSmoothIntent: state.domProfile === "logical-element-scroll-smooth-intent" });
  if (["logical-element-scroll", "logical-element-scroll-smooth-intent"].includes(state.domProfile)) installElementScroll(win, state, moveWindow);
}
// Experimental API-surface compatibility only: no real fullscreen, trusted
// activation, top-layer behavior, or layout. Requests must not report success.
function installFullscreenDetection(win) {
  const element = win.Element.prototype;
  const document = win.Document.prototype;
  const available = [
    typeof element.requestFullscreen === "function",
    typeof document.exitFullscreen === "function",
    "fullscreenElement" in document,
    "fullscreenEnabled" in document
  ];
  if (available.every(Boolean)) return;
  if (available.some(Boolean)) throw new Error("UNSUPPORTED_PARTIAL_FULLSCREEN_IMPLEMENTATION");
  function unsupported() {
    return win.Promise.reject(new win.DOMException("Browserless fullscreen is not supported", "NotSupportedError"));
  }
  Object.defineProperties(element, {
    requestFullscreen: { configurable: true, writable: true, value: unsupported }
  });
  Object.defineProperties(document, {
    exitFullscreen: { configurable: true, writable: true, value: unsupported },
    fullscreenElement: { configurable: true, get() { return null; } },
    fullscreenEnabled: { configurable: true, get() { return false; } }
  });
}
module.exports = { installEmptyRangeGeometry, installLogicalCaretGeometry, installLogicalDOM, installFullscreenDetection, installDialogs, installScrollIntent };
