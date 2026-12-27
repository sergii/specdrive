// Intercept JSON consumption only in this fixture. Requests hit Rails once.
// Releasing a reply never issues a second request.
(() => {
  const original = window.fetch.bind(window);
  const pending = new Map();
  const lab = window.lab = { requests: [], ready: [], delivered: [], settled: [], errors: [], hold: false };
  window.addEventListener("unhandledrejection", event => lab.errors.push(String(event.reason)));
  window.addEventListener("error", event => lab.errors.push(event.message));
  window.fetch = async (url, options = {}) => {
    const id = lab.requests.length;
    lab.requests.push({ method: options.method || "GET", url });
    const response = await original(url, options);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const parse = response.json.bind(response);
    response.json = async () => {
      const body = await parse();
      lab.ready.push(id);
      if (lab.hold) await new Promise(resolve => pending.set(id, resolve));
      lab.delivered.push(id);
      // This fixture commits its DOM update in the same microtask checkpoint.
      setTimeout(() => lab.settled.push(id), 0);
      return body;
    };
    return response;
  };
  lab.release = id => {
    const resolve = pending.get(id);
    if (!resolve) throw new Error("Response not pending: " + id);
    pending.delete(id);
    resolve();
    return true;
  };
})();
