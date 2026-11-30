// Phase-2 welcome screen: click "Internet" and screenshot the meta server list fetched from inside wasm.
import { spawn } from "node:child_process"; import { writeFileSync } from "node:fs";
const port = 9660; const sleep = ms => new Promise(r => setTimeout(r, ms));
const ch = spawn("google-chrome", ["--headless=new", `--remote-debugging-port=${port}`, "--no-sandbox", "--user-data-dir=/tmp/xp-p2w-" + Date.now(), "--no-proxy-server", "--window-size=1024,768", "about:blank"], { stdio: "ignore" });
let t; for (let i = 0; i < 50; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result?.value;
const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(n, Buffer.from(r.result.data, "base64")); console.log("shot", n); };
await send("Page.navigate", { url: process.argv[2] });
for (let i = 0; i < 120; i++) { if (await ev("window.__ready === true")) break; await sleep(500); }
await ev("document.getElementById('log').style.display='none'");
await sleep(10000); await shot(process.argv[3] + "-a.png");
const [x, y] = process.argv[4].split(",").map(Number);
await ev(`(()=>{const k=window.vm.evdev; return !!k})()`);
// click inside the guest: move the evdev tablet/mouse; simplest is the page canvas -> forward pointer (not wired), so use evdev tablet directly
await ev(`(async()=>{const e=window.vm.evdev; e.moveTo((${x}+0.5)/1024,(${y}+0.5)/768); await new Promise(r=>setTimeout(r,200)); e.tabletButton(272,true); await new Promise(r=>setTimeout(r,80)); e.tabletButton(272,false); return Object.keys(Object.getPrototypeOf(e)).join(',')})()`).then(v => console.log("evdev:", v));
await sleep(12000); await shot(process.argv[3] + "-b.png"); ch.kill(); process.exit(0);
