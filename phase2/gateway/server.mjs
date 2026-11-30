// xpilot-play phase 2 host: static files (HTTP Range for the lazily read guest image) + the Wisp
// gateway at /wisp/ that carries the guest's TCP (meta list) and UDP (game) to real sockets,
// restricted to the meta server and the game servers it lists (allowlist.mjs).
//
// env: PORT (8090)  ROOT (../web)  STATIC=0 (gateway only, e.g. behind Caddy)  ORIGINS=https://play.xpilot.org,...
//      META=meta.xpilot.org:4401  META_ALIASES=meta2.xpilot.org  STATIC_HOSTS=extra game hosts  DNS_OVERRIDE=name=ip,...  ALLOW_PRIVATE=1 (tests)
//      WISP_LOG=debug  MAX_CONN_PER_IP (4)  TRUST_PROXY=ip,... (reverse proxy whose X-Forwarded-For is believed)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
import { createAllowlist } from "./allowlist.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = +env.PORT || 8090;
const ROOT = path.resolve(here, env.ROOT || "../web");
const FILES = {
  "/unkernel/": path.resolve(here, "../node_modules/unkernel/dist"),
  "/xpilot-root.erofs": path.resolve(here, env.IMAGE || "../image/out/xpilot-root.erofs"),
};
const pins = Object.fromEntries((env.DNS_OVERRIDE || "").split(",").filter(Boolean).map(p => p.split("=")));
const ORIGINS = (env.ORIGINS || "").split(",").filter(Boolean);
const MAX_PER_IP = +env.MAX_CONN_PER_IP || 4;

logging.set_level(env.WISP_LOG === "debug" ? logging.DEBUG : logging.WARN);   // WISP_LOG=debug for per-stream logs
Object.assign(wisp.options, {
  allow_udp_streams: true, allow_tcp_streams: true,
  allow_private_ips: env.ALLOW_PRIVATE === "1", allow_loopback_ips: false,
  stream_limit_total: 16, stream_limit_per_host: 8,
  parse_real_ip_from: ["127.0.0.1", "::1", "::ffff:127.0.0.1", ...(env.TRUST_PROXY || "").split(",").filter(Boolean).flatMap(ip => [ip, `::ffff:${ip}`])],  // X-Forwarded-For from these
});
if (Object.keys(pins).length) { const dns = await import("node:dns/promises");
  wisp.options.dns_method = async (n) => pins[n] ?? (await dns.lookup(n, { family: 4 })).address; }

const allow = createAllowlist({ meta: env.META || "meta.xpilot.org:4401", metaAliases: (env.META_ALIASES ?? "meta2.xpilot.org").split(",").filter(Boolean), pins,
  staticHosts: (env.STATIC_HOSTS || "").split(",").filter(Boolean), refreshSecs: +env.REFRESH_SECS || 60 });
// Enforce the policy at stream creation (wisp-js has no per-protocol host filter): the stream is
// closed synchronously, before wisp-js finishes its own lookup/setup, so no datagram leaves.
const orig = wisp.ServerConnection.prototype.create_stream;
wisp.ServerConnection.prototype.create_stream = function (id, type, hostname, port) {
  orig.call(this, id, type, hostname, port);
  const why = allow.check(type, hostname, port);
  if (why) { console.warn(`[deny] ${type === 2 ? "udp" : "tcp"} ${hostname}:${port} (${why})`); this.close_stream(id, 0x48, true); }
};

const perIp = new Map();
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".sh": "text/plain" };
function resolveFile(url) {
  for (const [pre, dst] of Object.entries(FILES)) if (url.startsWith(pre)) return pre.endsWith("/") ? path.join(dst, path.normalize(url.slice(pre.length))) : dst;
  return path.join(ROOT, url === "/" ? "index.html" : path.normalize(url));
}
const srv = http.createServer((req, res) => {
  if (req.url === "/servers.json") {           // the meta list the allowlist already holds (Caddy maps play.xpilot.org/servers.json here)
    const { servers, listedAt } = allow.servers;
    res.writeHead(listedAt ? 200 : 503, { "content-type": "application/json", "cache-control": "public, max-age=15", "access-control-allow-origin": "*" });
    return res.end(JSON.stringify({ meta: env.META || "meta.xpilot.org:4401", age: listedAt ? Math.round((Date.now() - listedAt) / 1000) : null, servers }));
  }
  if (env.STATIC === "0") { res.writeHead(200, { "content-type": "text/plain" }); return res.end(`xpilot wisp gateway; ${allow.size} UDP destinations\n`); }
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (url.includes("..")) { res.writeHead(400); return res.end(); }
  const file = resolveFile(url);
  let st; try { st = fs.statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404); return res.end("not found"); }
  const h = { "content-type": types[path.extname(file)] || "application/octet-stream", "accept-ranges": "bytes",
    "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cache-control": "no-cache" };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    const s = m[1] ? +m[1] : st.size - +m[2], e = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    res.writeHead(206, { ...h, "content-range": `bytes ${s}-${e}/${st.size}`, "content-length": e - s + 1 });
    return req.method === "HEAD" ? res.end() : fs.createReadStream(file, { start: s, end: e }).pipe(res);
  }
  res.writeHead(200, { ...h, "content-length": st.size });
  req.method === "HEAD" ? res.end() : fs.createReadStream(file).pipe(res);
});
srv.on("upgrade", (req, sock, head) => {
  if (!req.url.startsWith("/wisp/")) return sock.destroy();
  if (ORIGINS.length && !ORIGINS.includes(req.headers.origin)) { console.warn(`[deny] origin ${req.headers.origin}`); return sock.destroy(); }
  const ip = wisp.parse_real_ip(req.headers, req.socket.remoteAddress);
  const n = perIp.get(ip) || 0; if (n >= MAX_PER_IP) { console.warn(`[deny] too many connections from ${ip}`); return sock.destroy(); }
  perIp.set(ip, n + 1); sock.once("close", () => { const k = (perIp.get(ip) || 1) - 1; k ? perIp.set(ip, k) : perIp.delete(ip); });
  wisp.routeRequest(req, sock, head);
});
srv.listen(PORT, () => console.log(`xpilot-play gateway on :${PORT} (static=${env.STATIC !== "0"}, origins=${ORIGINS.join(" ") || "any"}, private=${wisp.options.allow_private_ips})`));
