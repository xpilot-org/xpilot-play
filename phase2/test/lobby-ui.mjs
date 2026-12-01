// Headless-Chrome check of the server list UI (unreachable section, ⓘ card, +wt/+ws tags):
//   node test/lobby-ui.mjs https://play.xpilot.org/ [shots-dir]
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
await until(`document.querySelector('#list .row[data-key^="157.230.15.236:"] .tp')`, 20000);   // meta2 transports arrive after the list
// 1. +wt tags on game1
const tags = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#list .row[data-key^="157.230.15.236:"]')].map(r=>[r.dataset.key,r.querySelector(".ver").textContent,r.querySelector(".tp")?.title]))`));
console.log(tags); assert.ok(tags.length >= 1 && tags.every(([, v, tip]) => /\+wt/.test(v) && /WebTransport/.test(tip))); ok("game1 rows show +wt: " + tags.map(x => x[1]).join(", "));
// 2. ⓘ hidden until the row is hovered, then visible and clickable
const op = sel => ev(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).opacity`);
const row = '#list .row[data-key="157.230.15.236:15346"]', ib = row + " .ib";
await mouse("mouseMoved", 5, 5); await sleep(300); assert.equal(await op(ib), "0"); ok("ⓘ invisible when the row is not hovered");
const [rx, ry] = await center(row + " .host"); await mouse("mouseMoved", rx, ry); await sleep(300); assert.equal(await op(ib), "1"); ok("ⓘ visible on row hover");
const [bx, by] = await center(ib); await mouse("mouseMoved", bx, by); await sleep(120);
assert.notEqual(await ev(`getComputedStyle(document.querySelector(${JSON.stringify(ib)})).boxShadow`), "none"); assert.equal(await ev(`getComputedStyle(document.querySelector(${JSON.stringify(ib)})).cursor`), "pointer"); ok("ⓘ hover ring + pointer cursor");
await sleep(600); assert.equal(await ev(`document.getElementById("ic").hidden`), false); ok("hover opens the card after a short delay");
await mouse("mousePressed", bx, by); await mouse("mouseReleased", bx, by); await sleep(300);
const info = JSON.parse(await ev(`(()=>{const c=document.getElementById("ic"),r=c.getBoundingClientRect();return JSON.stringify({hidden:c.hidden,x:r.x,y:r.y,r:r.right,b:r.bottom,vw:innerWidth,vh:innerHeight,text:c.querySelector("pre").textContent,exp:document.querySelector(${JSON.stringify(ib)}).getAttribute("aria-expanded")})})()`));
assert.equal(info.hidden, false); const j = JSON.parse(info.text); assert.equal(j.port, 15346); assert.ok(j.transports?.webtransport && j.transports?.websocket && j.transports.certHashSha256); assert.ok(j.map && j.version && "reachable" in j);
assert.ok(info.x >= 0 && info.y >= 0 && info.r <= info.vw && info.b <= info.vh, "card inside viewport " + JSON.stringify(info)); ok(`card open with merged JSON (${Object.keys(j).length} keys, transports incl.), inside the viewport`);
await shot("card");
await mouse("mouseMoved", 20, 400); await sleep(700); assert.equal(await ev(`document.getElementById("ic").hidden`), false); ok("pinned by click: stays open when the pointer leaves");
await ev(`document.getElementById("ic").querySelector(".cp").click()`); await sleep(300); ok("Copy JSON button: " + await ev(`document.querySelector("#ic .cp").textContent`));
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(200);
assert.equal(await ev(`document.getElementById("ic").hidden`), true); assert.ok(!/xpilot\.org\/?$/.test(await ev("location.href")) || /play\./.test(await ev("location.href"))); ok("Escape closes the card (and stays on the page)");
await mouse("mousePressed", bx, by); await mouse("mouseReleased", bx, by); await sleep(200); await mouse("mousePressed", 3, 3); await mouse("mouseReleased", 3, 3); await sleep(200);
assert.equal(await ev(`document.getElementById("ic").hidden`), true); ok("outside click closes the card");
// 3. unreachable section
const tog = await ev(`document.querySelector("#list .utog")?.textContent`); console.log("toggle:", tog); assert.match(tog, /^Show \d+ unreachable servers? ▾$/);
assert.equal(await ev(`document.querySelectorAll("#list .row.un").length`), 0); ok("unreachable servers hidden by default");
const [tx, ty] = await center("#list .utog"); await mouse("mouseMoved", tx, ty); await mouse("mousePressed", tx, ty); await mouse("mouseReleased", tx, ty); await sleep(400);
const n = await ev(`document.querySelectorAll("#list .row.un").length`); assert.ok(n > 0); assert.match(await ev(`document.querySelector("#list .utog").textContent`), /^Hide \d+ unreachable servers? ▴$/);
const un = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll("#list .row.un")].map(r=>({map:r.querySelector(".map").textContent,host:r.querySelector(".host").textContent,ver:r.querySelector(".ver").textContent,city:r.querySelector(".city")?.textContent||"",why:r.querySelector(".rs").textContent,ib:!!r.querySelector(".ib")})))`));
console.log(un.slice(0, 3)); assert.ok(un.every(u => u.map && /:\d+$/.test(u.host) && u.ver && u.why && u.ib)); ok(`expanded: ${n} unreachable rows with map, host:port, version, city, reason, ⓘ`);
const ux = (await center("#list .row.un .host"));
await mouse("mouseMoved", ux[0], ux[1]); await sleep(250); const ib2 = "#list .row.un .ib"; assert.equal(await op(ib2), "1");
const [ux2, uy2] = await center(ib2); await mouse("mouseMoved", ux2, uy2); await mouse("mousePressed", ux2, uy2); await mouse("mouseReleased", ux2, uy2); await sleep(300);
const uj = JSON.parse(await ev(`document.querySelector("#ic pre").textContent`)); assert.equal(uj.reachable, false); assert.ok(uj.reason); ok("ⓘ on an unreachable row shows its JSON (reason: " + uj.reason + ")");
await shot("unreachable");
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(150);
await mouse("mousePressed", tx, ty); await mouse("mouseReleased", tx, ty);
// 4. console errors
await sleep(500); console.log("console errors:", errors.length, errors); assert.equal(errors.length, 0); ok("zero JS console errors");
ch.kill(); console.log("ALL OK"); process.exit(0);
