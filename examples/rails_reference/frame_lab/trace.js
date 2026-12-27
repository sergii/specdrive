(() => {
  const trace = window.labTrace = [];
  const mark = name => trace.push([name, performance.now()]);
  document.addEventListener("click", event => mark("click:" + event.target.id), true);
  document.addEventListener("turbo:before-stream-render", event =>
    mark("stream:" + event.target.getAttribute("target")));
  for (const name of ["turbo:frame-render", "turbo:frame-load"]) {
    document.addEventListener(name, event => mark(name + ":" + event.target.id));
  }
  const previous = new Map();
  function record() {
    for (const id of ["receipt", "status", "identity", "result", "persisted"]) {
      const text = document.getElementById(id)?.textContent.trim();
      if (text !== previous.get(id)) {
        previous.set(id, text);
        mark(id + ":" + text);
      }
    }
  }
  record();
  new MutationObserver(record).observe(document.body,
    {childList: true, characterData: true, subtree: true});
  window.addEventListener("error", event => mark("error:" + event.message));
  window.addEventListener("unhandledrejection", () => mark("error:rejection"));
})();
