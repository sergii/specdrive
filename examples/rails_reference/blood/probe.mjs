import http from "node:http";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const bundle = readFileSync(new URL("../application.bundle.js", import.meta.url), "utf8");
const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (req.url === "/details") return res.end('<turbo-frame id="details"><p id="receipt">Receipt #42</p></turbo-frame>');
  if (req.url === "/approve") {
    res.setHeader("Content-Type", "text/vnd.turbo-stream.html");
    return res.end('<turbo-stream action="update" target="status"><template>Approved</template></turbo-stream>');
  }
  res.end(`<!doctype html><html><head><title>Probe</title></head><body>
    <section data-controller="expense" id="expense">
      <button id="add" data-action="expense#add">Add 25 EUR</button>
      <output id="total" data-expense-target="total">0</output>
    </section>
    <turbo-frame id="details"><a id="details-link" href="/details">Load details</a></turbo-frame>
    <a id="approve-link" href="/approve" data-turbo-stream>Approve</a>
    <output id="status">Pending</output>
    <script>${bundle}</script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let session = "";
async function wd(path, data, method = data ? "POST" : "GET") {
  const response = await fetch((process.env.WD_URL || "http://127.0.0.1:4444") + session + path, {
    method, headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data), signal: AbortSignal.timeout(10000)
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(path + " " + JSON.stringify(value).slice(0, 300));
  return value;
}
async function find(selector, expected) {
  const deadline = performance.now() + 3000;
  let last;
  do {
    const [el] = await wd("/elements", { using: "css selector", value: selector });
    if (el) {
      const path = "/element/" + el["element-6066-11e4-a52e-4f735466cecf"];
      if (!expected) return path;
      last = await wd(path + "/text");
      if (last === expected) return path;
    }
    await delay(40);
  } while (performance.now() < deadline);
  throw new Error(`${selector}: expected ${expected}, got ${last}`);
}
try {
  const { sessionId } = await wd("/session", { capabilities: { alwaysMatch: { browserName: "chrome" } } });
  session = "/session/" + sessionId;
  for (let i = 0; i < Number(process.env.PROBES || 1); i++) {
    const start = performance.now();
    await wd("/url", { url: "http://127.0.0.1:" + server.address().port + "/" });
    await find("#expense[data-ready=true] #total", "0");
    for (const [button, output, expected] of [
      ["#add", "#total", "25"], ["#details-link", "#receipt", "Receipt #42"],
      ["#approve-link", "#status", "Approved"]
    ]) {
      await wd(await find(button) + "/click", {});
      await find(output, expected);
    }
    console.log(JSON.stringify({ probe: i + 1, ms: performance.now() - start }));
  }
} finally {
  server.close();
  if (session) await wd("", undefined, "DELETE");
}
