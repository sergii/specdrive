const base = process.env.WD_URL || "http://127.0.0.1:4444";
let session = "";
async function request(path, body) {
  const response = await fetch(base + session + path, {
    method: body ? "POST" : "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const { value } = await response.json();
  if (!response.ok) throw Error(value.error);
  return value;
}
const html = '<button inert onclick="window.clicked=true">Save</button>';
session = "/session/" + (await request("/session", {
  capabilities: { alwaysMatch: { browserName: "chrome", ...(process.env.CHROME_BIN ? { "goog:chromeOptions": { binary: process.env.CHROME_BIN, args: ["--headless=new"] } } : {}) } }
})).sessionId;
try {
  await request("/url", { url: "data:text/html," + encodeURIComponent(html) });
  const el = await request("/element", { using: "css selector", value: "button" });
  try {
    await request("/element/" + el["element-6066-11e4-a52e-4f735466cecf"] + "/click", {});
  } catch (error) { console.log(error.message); }
  console.log(await request("/execute/sync", {
    script: "return { inert: document.querySelector('button').inert, clicked: !!window.clicked }", args: []
  }));
} finally { await request(""); }
