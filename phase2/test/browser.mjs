// Headless Chrome test of the phase-2 page: boot time, download size, screenshots, keys, key->pixel latency.
import { spawn } from "node:child_process"; import { writeFileSync, mkdirSync } from "node:fs";
const URL_ = process.argv[2]; const OUT = process.argv[3] || "shots"; mkdirSync(OUT, { recursive: true });
const port = 9650; const sleep = ms => new Promise(r => setTimeout(r, ms));
const ch = spawn("google-chrome", ["--headless=new", `--remote-debugging-port=${port}`, "--no-sandbox", "--user-data-dir=/tmp/xp-p2-" + Date.now(),
  "--no-proxy-server", "--window-size=1024,768", "about:blank"], { stdio: "ignore" });
const EXC = []; let t; for (let i = 0; i < 50; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); const byUrl = {}, urls = {}; let bytes = 0, reqs = 0, wsIn = 0, wsOut = 0;
ws.onmessage = e => { const m = JSON.parse(e.data); if (p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); }
  if (m.method === "Network.requestWillBeSent") urls[m.params.requestId] = m.params.request.url.replace(/^https?:\/\/[^/]+/, "");
  if (m.method === "Network.loadingFinished") { bytes += m.params.encodedDataLength; reqs++; const u = urls[m.params.requestId] || "?"; byUrl[u] = (byUrl[u] || 0) + m.params.encodedDataLength; }
  if (m.method === "Network.loadingFailed") console.log("  net fail:", urls[m.params.requestId], m.params.errorText, m.params.blockedReason || "", m.params.corsErrorStatus ? JSON.stringify(m.params.corsErrorStatus) : "");
  if (m.method === "Network.responseReceived" && m.params.response.status >= 400) console.log("  http", m.params.response.status, m.params.response.url);
  if (m.method === "Network.webSocketFrameReceived") wsIn += m.params.response.payloadData.length;
  if (m.method === "Network.webSocketFrameSent") { wsOut += m.params.response.payloadData.length; if (process.env.DUMP_WS) { const b = Buffer.from(m.params.response.payloadData, "base64"); console.log("  ws>", b[0], b.length > 4 ? b.readUInt32LE(1) : "", b.length - 5, b.subarray(5, 24).toString("hex")); } }
  if (m.method === "Network.webSocketFrameReceived" && process.env.DUMP_WS) { const b = Buffer.from(m.params.response.payloadData, "base64"); console.log("  ws<", b[0], b.length > 4 ? b.readUInt32LE(1) : "", b.length - 5, b.subarray(5, 24).toString("hex")); }
  if (m.method === "Runtime.consoleAPICalled") console.log("  page:", m.params.args.map(a => a.value ?? a.description).join(" ").slice(0, 300));
  if (m.method === "Runtime.exceptionThrown") EXC.push(1), console.log("  EXC:", JSON.stringify(m.params.exceptionDetails).slice(0, 400)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result?.value;
const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, "base64")); console.log("shot", n); };
const key = (type, k, code, vk) => send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
await send("Page.enable"); await send("Network.enable"); await send("Runtime.enable");
const t0 = Date.now(); await send("Page.navigate", { url: URL_ });
for (let i = 0; i < 240; i++) { if (await ev("window.__ready === true")) break; await sleep(500); }
console.log(`ready after ${(Date.now() - t0) / 1000}s; http ${reqs} reqs ${(bytes / 1048576).toFixed(1)} MiB`);
await sleep(12000); await shot("01-ingame");
console.log("client log:", JSON.stringify(await ev("window.sh('tail -2 /xp-client.log')")));
console.log(`after 12s more: http ${(bytes / 1048576).toFixed(1)} MiB; canvas fps ${await ev("window.__fps")}`);
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 600, y: 400, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 600, y: 400, button: "left", clickCount: 1 });
await key("keyDown", "Shift", "ShiftLeft", 16);
for (let i = 0; i < 12; i++) { await key("keyDown", "a", "KeyA", 65); await sleep(60); await key("keyUp", "a", "KeyA", 65); await key("keyDown", "Enter", "Enter", 13); await sleep(40); await key("keyUp", "Enter", "Enter", 13); }
await shot("02-flying"); await key("keyUp", "Shift", "ShiftLeft", 16);
const probe = `(()=>{const g=document.getElementById('c').getContext('2d');const d=g.getImageData(300,561,600,8).data;let n=0;for(let i=0;i<d.length;i+=4) if(d[i]>200&&d[i+1]>200&&d[i+2]>200) n++;return n;})()`;
const lat = [];
for (let n = 0; n < 6; n++) {
  await ev(`(()=>{window.__hit=null;const P=()=>${probe};window.__t0=performance.now();const L=()=>{if(P()>300){window.__hit=performance.now()-window.__t0;return;} if(performance.now()-window.__t0<3000) requestAnimationFrame(L);};requestAnimationFrame(L);return 1})()`);
  await key("keyDown", "m", "KeyM", 77); await sleep(30); await key("keyUp", "m", "KeyM", 77); await sleep(1200);
  lat.push(Math.round(await ev("window.__hit") ?? -1)); if (n === 0) await shot("03-talk");
  await key("keyDown", "Escape", "Escape", 27); await sleep(30); await key("keyUp", "Escape", "Escape", 27); await sleep(700);
}
console.log("key->pixel ms (talk window, unkernel in headless Chrome):", lat);
wsIn = 0; wsOut = 0; await sleep(5000); console.log(`wisp traffic 5s: in ${(wsIn / 5 / 1024).toFixed(1)} KiB/s out ${(wsOut / 5 / 1024).toFixed(1)} KiB/s (base64 len); fps ${await ev("window.__fps")}`);
const m = await send("Performance.getMetrics").catch(() => null);
console.log("stats", JSON.stringify(await ev("JSON.stringify({net: vm.stats().net, jit: vm.stats().jit?.compiled, heap: performance.memory?.usedJSHeapSize})")));
console.log("bytes by url (MiB):", JSON.stringify(Object.fromEntries(Object.entries(byUrl).filter(([, v]) => v > 50000).map(([k, v]) => [k, +(v / 1048576).toFixed(2)]))));
await shot("04-final"); console.log("uncaught exceptions:", EXC.length); ch.kill(); process.exit(0);
