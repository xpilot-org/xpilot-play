// Destination policy for the XPilot Wisp gateway.
//   TCP: only the meta server(s), ports 4400-4402 (server list).
//   UDP: only hosts the meta server currently lists (+ STATIC_HOSTS), ports 1024-65535
//        (servers hand each client an ephemeral UDP port after the 15345 contact).
// The list is refreshed from the meta server every REFRESH_SECS; entries live for 2 refreshes.
import net from "node:net";
import dns from "node:dns/promises";

// meta: the list source "host:port"; metaAliases: other meta names the client may also try
// (the 4.5.5 client falls back to meta2.xpilot.org) -- TCP to them is allowed too.
export function createAllowlist({ meta = "meta.xpilot.org:4401", metaAliases = ["meta2.xpilot.org"], staticHosts = [], pins = {}, refreshSecs = 60, log = console.log } = {}) {
  const [metaHost, metaPort] = meta.split(":");
  const metaNames = new Set([metaHost, ...metaAliases].map(h => h.toLowerCase()));
  const metaIPs = new Set();
  let udp = new Map();                       // host or IP (lower case) -> expiry ms
  let servers = [], listedAt = 0;            // last parsed meta list, for /servers.json
  const resolve = async (name) => pins[name] ?? (net.isIP(name) ? name : (await dns.lookup(name, { family: 4 })).address);
  const add = (h, exp) => { if (h) udp.set(h.toLowerCase(), exp); };

  function fetchList() {
    return new Promise(async (res, rej) => {
      let addr; try { addr = await resolve(metaHost); } catch (e) { return rej(e); }
      metaIPs.add(addr);
      const s = net.connect(+metaPort || 4401, addr); let buf = "";
      s.setTimeout(10000, () => s.destroy(new Error("meta timeout")));
      s.on("data", d => buf += d); s.on("error", rej); s.on("close", () => res(buf));
    });
  }
  async function refresh() {
    try {
      const text = await fetchList(); const exp = Date.now() + Math.max(2 * refreshSecs, 180) * 1000; let n = 0; const list = [];
      for (const line of text.split("\n")) {
        const f = line.trim().split(":"); if (f.length < 10) continue;
        if (f.length >= 18) list.push(parseServer(f));
        add(f[1], exp); if (net.isIPv4(f[f.length - 3])) add(f[f.length - 3], exp); n++;
        if (!net.isIP(f[1])) resolve(f[1]).then(ip => add(ip, exp)).catch(() => {});
      }
      for (const [h, e] of udp) if (e < Date.now()) udp.delete(h);
      // join target: the address the client should contact. Resolved here so the guest needs no DNS and
      // a name that only resolves privately (e.g. "gombert.local") falls back to the address the meta saw.
      await Promise.all(list.map(async v => { try { v.join = await resolve(v.host); if (!isPublic(v.join)) throw 0; } catch { v.join = net.isIPv4(v.ip) ? v.ip : v.host; } add(v.join, exp); }));
      servers = list; listedAt = Date.now();
      log(`[allowlist] ${n} servers from ${meta}; ${udp.size} UDP destinations`);
    } catch (e) { log(`[allowlist] meta refresh failed: ${e.message} (keeping ${udp.size})`); }
  }
  const forever = Number.MAX_SAFE_INTEGER;
  for (const h of metaNames) resolve(h).then(ip => metaIPs.add(ip)).catch(() => {});
  for (const h of staticHosts) { add(h, forever); resolve(h).then(ip => add(ip, forever)).catch(() => {}); }
  refresh(); const timer = setInterval(refresh, refreshSecs * 1000); timer.unref();

  return {
    refresh,
    /** 0 = allowed, else a reason string. type: 1 = TCP, 2 = UDP. Synchronous on purpose (no race with setup). */
    check(type, hostname, port) {
      const h = String(hostname).toLowerCase();
      if (type === 1) return (metaNames.has(h) || metaIPs.has(h)) && port >= 4400 && port <= 4402 ? 0 : "tcp only to the meta server";
      if (type === 2) return udp.has(h) && port >= 1024 ? 0 : "udp only to listed game servers";
      return "unknown stream type";
    },
    get size() { return udp.size; },
    /** The meta's current server list (parsed), and when it was fetched (0 = never). */
    get servers() { return { servers, listedAt }; },
  };
}

const isPublic = ip => net.isIPv4(ip) && !/^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^198\.1[89]\.|^2(2[4-9]|[3-5]\d)\./.test(ip);

// One line of the 4.5.5 meta list (port 4401). The map name may itself contain ':', so the fixed
// fields are taken from both ends: version:host:port:users:map...:size:author:status:bases:fps:
// players:sound:uptime:teambases:timing:ip:freebases:queue
export function parseServer(f) {
  const n = f.length, tail = f.slice(n - 11), head = f.slice(0, 4), mid = f.slice(4, n - 11);
  const [version, host, port, users] = head;
  const author = mid.pop(), size = mid.pop(), map = mid.join(":");
  const [status, bases, fps, players, sound, uptime, teambases, timing, ip, freebases, queue] = tail;
  const txt = s => String(s).replace(/[\u0000-\u001f\ufffd]/g, "").trim().slice(0, 60);
  return { version: txt(version), host: txt(host).toLowerCase(), port: +port || 15345, users: +users || 0, map: txt(map),
    size: txt(size).replace(/\s+/g, ""), author: txt(author), status: txt(status), bases: +bases || 0, fps: +fps || 0,
    players: players ? players.split(",").map(p => txt(p.split("=")[0])).filter(Boolean) : [], uptime: +uptime || 0,
    ip: txt(ip), queue: +queue || 0 };
}
