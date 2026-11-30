import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const port = 9555; const sleep = ms => new Promise(r => setTimeout(r, ms));
const ch = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox', '--user-data-dir=/tmp/xp-w', '--no-proxy-server', '--window-size=1100,800', 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 50; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const p = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(n, Buffer.from(r.result.data, 'base64')); };
const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
await send('Page.navigate', { url: process.argv[2] }); await sleep(4000);
await shot(process.argv[3] + '-a.png');
if (process.argv[4]) { const [x, y] = process.argv[4].split(',').map(Number); await click(x, y); await sleep(6000); await shot(process.argv[3] + '-b.png'); }
ch.kill(); process.exit(0);
