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
      const text = await fetchList(); const exp = Date.now() + 2 * refreshSecs * 1000; let n = 0;
      for (const line of text.split("\n")) {
        const f = line.trim().split(":"); if (f.length < 10) continue;
        add(f[1], exp); if (net.isIPv4(f[f.length - 3])) add(f[f.length - 3], exp); n++;
        if (!net.isIP(f[1])) resolve(f[1]).then(ip => add(ip, exp)).catch(() => {});
      }
      for (const [h, e] of udp) if (e < Date.now()) udp.delete(h);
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
  };
}
