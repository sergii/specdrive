// Experimental initial-document stylesheet loading, not CSS rendering.
// Fetch CSS and CSS imports only via the current Rack session.
const MAX_FILES = 128;
const MAX_BYTES = 8 * 1024 * 1024;
async function loadStylesheets(doc, url, request) {
  const esbuild = require("esbuild");
  const origin = new URL(url).origin;
  const cache = new Map();
  let bytes = 0, outputBytes = 0;
  function resolve(specifier, base = url) {
    const target = new URL(specifier, base);
    if (target.origin !== origin || target.username || target.password) throw new Error("UNSUPPORTED_EXTERNAL_STYLESHEET: " + target.href);
    target.hash = "";
    return target.href;
  }
  async function read(target) {
    if (!cache.has(target)) {
      if (cache.size >= MAX_FILES) throw new Error("Stylesheet file limit exceeded");
      cache.set(target, (async () => {
        const reply = await request(target);
        if (reply.status !== 200) throw new Error("Stylesheet HTTP " + reply.status + ": " + target);
        if (reply.url !== target) throw new Error("UNSUPPORTED_STYLESHEET_REDIRECT");
        const mime = Object.entries(reply.headers).find(([name]) => name.toLowerCase() === "content-type")?.[1] || "";
        if (!/^text\/css(?:\s*;|$)/i.test(mime)) throw new Error("Unsupported stylesheet MIME: " + mime);
        bytes += Buffer.byteLength(reply.body);
        if (bytes > MAX_BYTES) throw new Error("Stylesheet byte limit exceeded");
        return reply.body;
      })());
    }
    return cache.get(target);
  }
  const links = Array.from(doc.querySelectorAll("link[rel]")).filter(link =>
    link.rel.toLowerCase().split(/\s+/).includes("stylesheet"));
  if (links.length > MAX_FILES) throw new Error("Stylesheet link limit exceeded");
  if (links.length && doc.querySelector("base[href]")) throw new Error("UNSUPPORTED_STYLESHEET_BASE");
  for (const link of links) {
    if (link.rel.toLowerCase().trim() !== "stylesheet" || ["disabled","integrity","title","crossorigin"].some(a => link.hasAttribute(a)))
      throw new Error("UNSUPPORTED_STYLESHEET_LINK");
    const href = link.getAttribute("href");
    if (!href) throw new Error("Missing stylesheet href");
    const target = resolve(href);
    const result = await esbuild.build({
      entryPoints: [target], bundle:true, write:false, outfile:"stylesheet.css",
      platform:"browser", target:"esnext", logLevel:"silent",
      plugins:[{name:"specdrive-rack-css",setup(build){
        build.onResolve({filter:/.*/}, args => {
          // Fonts/images and other CSS url() resources are not fetched/rendered.
          // Preserve their resolved URL; no network request is made.
          if (args.kind === "url-token") {
            const resource = args.path.startsWith("#") ? args.path : new URL(args.path,args.importer || url).href;
            return {path:resource,external:true};
          }
          if (!["entry-point","import-rule"].includes(args.kind)) throw new Error("UNSUPPORTED_STYLESHEET_RESOLUTION");
          return {path:resolve(args.path,args.importer || url),namespace:"rack-css"};
        });
        build.onLoad({filter:/.*/,namespace:"rack-css"},async args=>({contents:await read(args.path),loader:"css"}));
      }}]
    });
    if (result.warnings.length) throw new Error("Stylesheet bundle warnings: " + result.warnings.map(w => "["+w.id+"] "+w.text).join("; "));
    if (result.outputFiles.length !== 1) throw new Error("Unexpected stylesheet bundle output");
    const source = result.outputFiles[0].text;
    outputBytes += Buffer.byteLength(source);
    if (outputBytes > MAX_BYTES) throw new Error("Stylesheet output limit exceeded");
    if (/<\/style\b/i.test(source)) throw new Error("UNSUPPORTED_STYLESHEET_END_TAG");
    // Keep original link identity for Turbo's tracked head comparison.
    // Initial-document projection only: dynamic link loading is not emulated.
    const style = doc.createElement("style");
    style.setAttribute("data-specdrive-stylesheet",target);
    if (link.hasAttribute("media")) style.setAttribute("media",link.getAttribute("media"));
    style.textContent = source;
    link.after(style);
  }
}
module.exports = { loadStylesheets };
