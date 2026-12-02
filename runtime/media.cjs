// Explicit static environment, not a CSS layout or responsive rendering engine.
const WIDTH = 1200, HEIGHT = 1000;
// Explicit non-touch desktop capability, not a mobile device or UA spoof.
function installNonTouchDesktop(win) {
  for (let owner = win; owner; owner = Object.getPrototypeOf(owner)) {
    for (const key of Object.getOwnPropertyNames(owner)) {
      if (!/^ontouch(?:start|move|end|cancel)$/.test(key)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      if (!descriptor.configurable || !Reflect.deleteProperty(owner, key)) {
        throw new Error("UNSUPPORTED_NON_TOUCH_DESKTOP: " + key);
      }
    }
  }
  if ("ontouchstart" in win || Number(win.navigator.maxTouchPoints || 0) > 0 ||
      Number(win.navigator.msMaxTouchPoints || 0) > 0) throw new Error("UNSUPPORTED_NON_TOUCH_DESKTOP");
}
function installStaticMedia(win, { nonTouch = false } = {}) {
  if (nonTouch) installNonTouchDesktop(win);
  if (typeof win.matchMedia === "function") throw new Error("Static media profile would override a native implementation");
  const evaluate = query => {
    const text = query.trim().toLowerCase();
    if (text === "all" || text === "screen") return true;
    if (text === "print") return false;
    let match = text.match(/^\(\s*(min-|max-)?(width|height)\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/);
    if (match) {
      const value = match[2] === "width" ? WIDTH : HEIGHT;
      const limit = Number(match[3]);
      return match[1] === "min-" ? value >= limit : match[1] === "max-" ? value <= limit : value === limit;
    }
    match = text.match(/^\(\s*prefers-reduced-motion\s*:\s*(reduce|no-preference)\s*\)$/);
    if (match) return match[1] === "reduce";
    match = text.match(/^\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)$/);
    if (match) return match[1] === "light";
    match = text.match(/^\(\s*orientation\s*:\s*(portrait|landscape)\s*\)$/);
    if (match) return match[1] === "landscape";
    // A static desktop browser document is not an installed PWA.
    match = text.match(/^\(\s*display-mode\s*:\s*(browser|standalone)\s*\)$/);
    if (match) return match[1] === "browser";
    throw new Error("UNSUPPORTED_MEDIA_QUERY: " + query);
  };
  win.matchMedia = query => {
    const media = String(query);
    const matches = evaluate(media);
    const result = new win.EventTarget();
    Object.defineProperties(result, {
      media: { value: media, enumerable: true },
      matches: { value: matches, enumerable: true }
    });
    result.onchange = null;
    result.addListener = listener => result.addEventListener("change", listener);
    result.removeListener = listener => result.removeEventListener("change", listener);
    return result;
  };
}
module.exports = { installStaticMedia };
