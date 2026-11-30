// XPilot browser-session broker (Node 24, zero deps).
// GET /            -> landing page with a name box
// GET /new?name=X  -> starts one xpilot-browser-web container for this player, redirects to it
// /s/<id>/...      -> reverse-proxies HTTP + WebSocket (noVNC/websockify) to that container
// Idle sessions (no open WebSocket for IDLE_SECS) are removed. Talks to Docker over its unix socket.
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';

const PORT = +process.env.PORT || 8080;
const IMAGE = process.env.IMAGE || 'xpilot-browser-web:4.5.5';
const NETWORK = process.env.NETWORK || 'xpilot';            // docker network shared with broker
const MAX = +process.env.MAX_SESSIONS || 6;
const IDLE = (+process.env.IDLE_SECS || 120) * 1000;
const XPILOT_ARGS = process.env.XPILOT_ARGS ?? '';           // e.g. "-join server" for a fixed server
const BASE = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');  // public prefix, e.g. /stream/ behind Caddy handle_path
const EXTRA_HOSTS = (process.env.EXTRA_HOSTS || '').split(',').filter(Boolean);
const sessions = new Map(); // id -> {cid, ip, ws:0, last}

function docker(method, path, body) {
  return new Promise((res, rej) => {
    const req = http.request({ socketPath: '/var/run/docker.sock', method, path: '/v' + (process.env.DOCKER_API || '1.41') + path,   // 1.41 = Docker 20.10, still accepted by current engines
      headers: { 'content-type': 'application/json' } }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => r.statusCode < 300 ? res(d ? JSON.parse(d) : {}) : rej(new Error(`${r.statusCode} ${d}`)));
    });
    req.on('error', rej); if (body) req.write(JSON.stringify(body)); req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s || 'pilot').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 14) || 'pilot';

async function start(name) {
  const id = crypto.randomBytes(6).toString('hex');
  const c = await docker('POST', `/containers/create?name=xpweb-${id}`, {
    Image: IMAGE, Env: [`XPILOT_NAME=${name}`, `XPILOT_ARGS=${XPILOT_ARGS}`],
    Labels: { 'xpilot.session': id },
    HostConfig: { AutoRemove: true, NetworkMode: NETWORK, ShmSize: 64 << 20, Memory: 256 << 20,
      NanoCpus: 1e9, PidsLimit: 128, ExtraHosts: EXTRA_HOSTS, ReadonlyRootfs: false,
      SecurityOpt: ['no-new-privileges'], CapDrop: ['ALL'] } });
  await docker('POST', `/containers/${c.Id}/start`);
  const info = await docker('GET', `/containers/${c.Id}/json`);
  const ip = info.NetworkSettings.Networks[NETWORK].IPAddress;
  for (let i = 0; i < 50; i++) {         // wait for websockify
    const ok = await new Promise(r => { const s = net.connect(6080, ip, () => { s.end(); r(true); }); s.on('error', () => r(false)); });
    if (ok) break; await sleep(100);
  }
  sessions.set(id, { cid: c.Id, ip, ws: 0, last: Date.now() });
  console.log(new Date().toISOString(), 'start', id, name, ip, `(${sessions.size}/${MAX})`);
  return id;
}
async function stop(id) {
  const s = sessions.get(id); if (!s) return; sessions.delete(id);
  console.log(new Date().toISOString(), 'stop', id);
  try { await docker('POST', `/containers/${s.cid}/stop?t=3`); } catch {}
}
async function prune() {                  // forget sessions whose container is gone (crashed, stopped by hand)
  await Promise.all([...sessions].map(async ([id, s]) => {
    try { const j = await docker('GET', `/containers/${s.cid}/json`); if (!j.State?.Running) throw 0; }
    catch { sessions.delete(id); console.log(new Date().toISOString(), 'gone', id); }
  }));
}
setInterval(() => { const now = Date.now();
  for (const [id, s] of sessions) if (s.ws === 0 && now - s.last > IDLE) stop(id); }, 10000);

const head = t => `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${t}</title>
<link rel=icon href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23000'/%3E%3Cpath d='M8 1 14 15 8 11 2 15Z' fill='none' stroke='%23fff' stroke-width='1.5'/%3E%3C/svg%3E">
<style>body{background:#000;color:#ddd;font:15px 'Lucida Grande',Verdana,Helvetica,sans-serif;margin:0;padding:10vh 16px}main{max-width:520px;margin:0 auto}
h1{color:#4c3;font-size:22px}a{color:#4a7dff}input{font:inherit;padding:6px 8px;background:#111;color:#fff;border:1px solid #888}
button{font:inherit;font-weight:bold;padding:7px 16px;background:#f83820;color:#fff;border:1px solid #fff;cursor:pointer}
:focus-visible{outline:2px solid #fff;outline-offset:2px}small{color:#999}form{display:flex;flex-wrap:wrap;gap:8px}</style><main>`;
const foot = `<p><small><a href="/">In-page version</a> (faster, no seat limit) &middot; <a href="https://www.xpilot.org/">xpilot.org</a></small></p></main>`;
const landing = head('XPilot 4.5.5 - streamed version') + `<h1>XPilot 4.5.5, streamed</h1>
<p>For browsers that can't run the <a href="/">in-page version</a>: the classic client runs on our server and is streamed to you. Seats are limited (${MAX}); a seat is freed ${IDLE / 1000}s after you close the tab. Needs a keyboard.</p>
<form action="new"><label for=n hidden>Pilot name</label><input id=n name=name maxlength=14 placeholder="your pilot name" autocomplete=nickname autofocus>
<button>Launch</button></form>` + foot;
const full = head('All seats taken - XPilot') + `<h1>All seats are taken</h1><p>All ${MAX} streamed seats are in use. Try again in a minute, or use the <a href="/">in-page version</a>, which has no seat limit.</p>
<p><a href="./">Try again</a></p>` + foot;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/' ) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(landing); }
  if (u.pathname === '/healthz') { res.writeHead(200); return res.end(JSON.stringify({ sessions: sessions.size, max: MAX })); }
  if (u.pathname === '/new') {
    if (sessions.size >= MAX) await prune();
    if (sessions.size >= MAX) { res.writeHead(503, { 'content-type': 'text/html', 'retry-after': '60' }); return res.end(full); }
    try { const id = await start(clean(u.searchParams.get('name')));
      res.writeHead(302, { location: `s/${id}/play.html?path=${BASE.slice(1)}s/${id}/websockify` }); return res.end();
    } catch (e) { console.error(e); res.writeHead(500, { 'content-type': 'text/html' }); return res.end(head('Error - XPilot') + '<h1>Could not start a session</h1><p><a href="./">Try again</a></p>' + foot); }
  }
  const m = u.pathname.match(/^\/s\/([0-9a-f]{12})(\/.*)$/); const s = m && sessions.get(m[1]);
  if (!s) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end(head('Session ended - XPilot') + '<h1>This session has ended</h1><p>Sessions are removed when idle. <a href="' + BASE + '">Start a new one</a>.</p>' + foot); }
  s.last = Date.now();
  const p = http.request({ host: s.ip, port: 6080, path: m[2] + u.search, method: req.method, headers: req.headers },
    r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(p);
});
server.on('upgrade', (req, sock, head) => {          // WebSocket: raw TCP splice after rewriting the path
  const m = req.url.match(/^\/s\/([0-9a-f]{12})(\/.*)$/); const s = m && sessions.get(m[1]);
  if (!s) return sock.destroy();
  const up = net.connect(6080, s.ip, () => {
    up.setNoDelay(true); sock.setNoDelay(true);
    let h = `${req.method} ${m[2]} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) h += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    up.write(h + '\r\n'); if (head?.length) up.write(head);
    s.ws++; sock.pipe(up).pipe(sock);
  });
  const done = () => { if (!up.__d) { up.__d = 1; s.ws = Math.max(0, s.ws - 1); s.last = Date.now(); } sock.destroy(); up.destroy(); };
  up.on('error', done); sock.on('error', done); up.on('close', done); sock.on('close', done);
});
server.listen(PORT, () => console.log(`broker on :${PORT}, image ${IMAGE}, network ${NETWORK}, max ${MAX}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { await Promise.all([...sessions.keys()].map(stop)); process.exit(0); });
