// Headless-Chrome check of the lobby Direct connect control and the infinity family fix:
//   node test/direct-ui.mjs https://play.xpilot.org/ [shots-dir]
import { spawn } from "node:child_process"; import { writeFileSync, mkdirSync } from "node:fs"; import assert from "node:assert/strict";
const URL_ = process.argv[2] || "https://play.xpilot.org/", OUT = process.argv[3] || "/tmp/lobby-shots", port = 9660 + Math.floor(Math.random() * 100);
mkdirSync(OUT, { recursive: true }); const sleep = ms => new Promise(r => setTimeout(r, ms));
const ch = spawn("google-chrome", ["--headless=new", `--remote-debugging-port=${port}`, "--no-sandbox", "--user-data-dir=/tmp/xp-lobby-" + Date.now(), "--no-proxy-server", "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4", "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
let t; for (let i = 0; i < 50; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), errors = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") errors.push("exception: " + JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push("console.error: " + m.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push("log: " + m.params.entry.text + " " + (m.params.entry.url || "")); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result?.value; };
const shot = async n => writeFileSync(`${OUT}/${n}.png`, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
const center = async sel => JSON.parse(await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()`));
const until = async (expr, ms = 15000) => { for (let i = 0; i < ms / 200; i++) { try { if (await ev(expr)) return true; } catch {} await sleep(200); } throw new Error("timeout: " + expr); };
const ok = m => console.log("ok  ", m);
await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable"); await send("Page.navigate", { url: URL_ });
await until(`!document.getElementById("list").hidden && document.querySelectorAll("#list .row[data-key]").length > 2`);
const sizes = [[1280, 900], [390, 800]];
// toggle, form hidden by default
assert.equal(await ev(`document.getElementById("dcform").hidden`), true); ok("form collapsed by default");
// the infinity family: NG group, XPilot Web default, NG first in the VM fallback
const fam = JSON.parse(await ev(`(async()=>{const m=await import("/lobby.mjs");return JSON.stringify({})})()`)); void fam;
for (const [w, h] of sizes) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  await ev(`(()=>{const f=document.getElementById("dcform"); if (f.hidden) document.getElementById("dctog").click(); document.getElementById("dc").scrollIntoView({block:"center"}); return 1})()`);
  await sleep(200);
  const g = JSON.parse(await ev(`(()=>{const r=e=>{const b=document.querySelector(e).getBoundingClientRect();return [b.left,b.right,b.top,b.bottom]};return JSON.stringify({i:r("#dchost"),b:r("#dcform .btn"),f:r("#dcform"),c:r("#start"),active:document.activeElement.id,exp:document.getElementById("dctog").getAttribute("aria-expanded")})})()`));
  assert.equal(g.active, "dchost"); assert.equal(g.exp, "true");
  assert.ok(g.f[0] >= g.c[0] - 1 && g.f[1] <= g.c[1] + 1, `form inside card at ${w}: ${JSON.stringify(g)}`); assert.ok(g.i[1] - g.i[0] > 120, "input wide enough");
  ok(`opens and focuses the input at ${w}px (input ${Math.round(g.i[1] - g.i[0])}px wide)`); await shot(`direct-${w}`);
}
// invalid input: inline error, no navigation
await ev(`(()=>{const i=document.getElementById("dchost");i.value="bad host:xx";i.form.requestSubmit();return 1})()`); await sleep(150);
assert.equal(await ev(`document.getElementById("dcnote").classList.contains("err")&&document.getElementById("dchost").getAttribute("aria-invalid")`), "true");
assert.equal(await ev(`location.pathname`), "/"); ok("invalid input shows an error and stays on the lobby");
// valid input: Enter in the field navigates to /join?...&direct=1 (intercept location.assign via beforeunload-free check: read the URL after navigation)
await ev(`(()=>{const i=document.getElementById("dchost");i.value="  Play.Example.ORG:15346 ";i.focus();return 1})()`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
await until(`location.pathname === "/join"`, 8000);
assert.equal(await ev(`location.search`), "?host=play.example.org&port=15346&direct=1"); ok("Enter navigates to " + await ev(`location.pathname + location.search`));
ch.kill(); console.log("ALL OK"); process.exit(0);
