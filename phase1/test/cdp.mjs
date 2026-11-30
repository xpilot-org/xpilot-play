// Minimal CDP driver (Node 24, no deps): launches headless Chrome, opens play.html,
// screenshots, injects keys, measures WS frame rate/bandwidth and key->pixel latency.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:16081/play.html';
const OUT = process.argv[3] || './shots';
mkdirSync(OUT, { recursive: true });
const port = 9400 + Math.floor(Math.random() * 100);
const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
  '--user-data-dir=/tmp/xp-cdp-' + port, '--no-proxy-server', '--window-size=1100,860', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets; for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map(); const wsFrames = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Network.webSocketFrameReceived') wsFrames.push({ t: m.params.timestamp, n: m.params.response.payloadData.length });
  if (process.env.DEBUG_WS && /^Network.webSocket(Created|HandshakeResponseReceived|FrameError|Closed)|^Runtime.consoleAPICalled|^Runtime.exceptionThrown|^Log.entryAdded/.test(m.method)) console.log('  dbg', m.method, JSON.stringify(m.params).slice(0, 300)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', name); };
const evalJs = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result?.value;
const key = async (type, k, code, vk, text) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text });
const tap = async (k, code, vk, holdMs = 80, text) => { await key('keyDown', k, code, vk, text); await sleep(holdMs); await key('keyUp', k, code, vk); };

await send('Page.enable'); await send('Network.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.navigate', { url: URL_ });
for (let i = 0; i < 60; i++) { if ((await evalJs("document.getElementById('status')?.textContent")) === 'connected') break; await sleep(250); }
console.log('status:', await evalJs("document.getElementById('status').textContent"));
await sleep(2500); await shot('01-connected');
// focus canvas
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 500, y: 400, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 500, y: 400, button: 'left', clickCount: 1 });
// stream stats over 5 s idle
wsFrames.length = 0; await sleep(5000);
const span = wsFrames.length > 1 ? wsFrames.at(-1).t - wsFrames[0].t : 0;
const bytes = wsFrames.reduce((a, f) => a + f.n, 0);
console.log(`ws frames: ${wsFrames.length} in ${span.toFixed(2)}s => ${(wsFrames.length / span).toFixed(1)}/s, ${(bytes / span / 1024).toFixed(1)} KiB/s (base64 len)`);
// fly: thrust + turn + fire
await key('keyDown', 'Shift', 'ShiftLeft', 16);
for (let i = 0; i < 10; i++) { await tap('a', 'KeyA', 65, 60, 'a'); await tap('Enter', 'Enter', 13, 40, '\r'); }
await shot('02-flying'); await key('keyUp', 'Shift', 'ShiftLeft', 16);
await sleep(300);
// key->pixel latency: 'm' opens XPilot's talk window (white box at canvas y~565 of 1024x768).
// Count near-white pixels in a strip over that row on every rAF; time from keyDown dispatch.
const probe = `(()=>{const c=document.querySelector('#screen canvas');const g=c.getContext('2d');
  const d=g.getImageData(300,561,600,8).data; let n=0; for(let i=0;i<d.length;i+=4) if(d[i]>200&&d[i+1]>200&&d[i+2]>200) n++; return n;})()`; // talk-window border rows (canvas px)
const lat = [];
for (let n = 0; n < 8; n++) {
  const before = await evalJs(probe);
  await evalJs(`(()=>{window.__hit=null;const P=()=>${probe};window.__t0=performance.now();
    const loop=()=>{ if(P()>300){window.__hit=performance.now()-window.__t0;return;} if(performance.now()-window.__t0<2000) requestAnimationFrame(loop);};
    requestAnimationFrame(loop);return 1;})()`);
  await key('keyDown', 'm', 'KeyM', 77, 'm');
  await sleep(30); await key('keyUp', 'm', 'KeyM', 77);
  await sleep(700);
  lat.push({ before, ms: await evalJs('window.__hit') });
  if (n === 0) await shot('03-talk-open');
  await tap('Escape', 'Escape', 27, 30); await sleep(500);
}
console.log('key->pixel latency (talk window, box-local, no WAN):', JSON.stringify(lat));
await shot('04-final');
ws.close(); chrome.kill();
