// Pure helpers for the play.xpilot.org server list (no DOM): transport matching against meta2.xpilot.org/v1/servers.json,
// the "+wt+ws" tag, the merged JSON shown in the ⓘ card, and popover placement. Tested by test/lobby.test.mjs.

// meta2 list -> Map "host:port" / "ip:port" -> transports object (only entries that advertise some transport)
export function transportIndex(list) {
  const idx = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    const t = m && m.transports;
    if (!t || typeof t !== "object" || !m.port) continue;
    for (const h of [m.host, m.ip]) if (h) idx.set(`${String(h).toLowerCase()}:${m.port}`, t);
  }
  return idx;
}
// a servers.json entry matches on (ip, port) or (host, port); `join` is the address the relay dials
export function transportsFor(idx, s) {
  if (!idx || !idx.size || !s) return null;
  for (const h of [s.host, s.join, s.ip]) { const t = h && idx.get(`${String(h).toLowerCase()}:${s.port}`); if (t) return t; }
  return null;
}
// XPilot Infinity's own WebSocket (xpilot-infinity-v1 on /xpilot): `infinity`, or a `websocket` URL ending in /xpilot
export const isInfinityWs = u => typeof u === "string" && /^wss?:\/\/[^/?#]+\/xpilot\/?(?:[?#]|$)/i.test(u);
export const transportFlags = t => ({ wt: !!(t && t.webtransport), ws: !!(t && (t.websocket || t.infinity)),
  iws: !!(t && (t.infinity || isInfinityWs(t.websocket) || t.protocol === "xpilot-infinity-v1")) });
export function transportTag(t) { const f = transportFlags(t); return (f.wt ? "+wt" : "") + (f.ws ? "+ws" : ""); }
export function transportTip(t) {
  const f = transportFlags(t), a = [];
  if (f.wt) a.push("direct WebTransport (+wt)"); if (f.ws) a.push(f.iws ? "direct XPilot Infinity WebSocket (+ws)" : "direct WebSocket (+ws)");
  return a.length ? `This server advertises ${a.join(" and ")}: XPilot Web can connect straight to it, without the play.xpilot.org relay.` : "";
}
// everything we know about a server: its servers.json entry plus the transports meta2 advertises for it
export function mergedInfo(s, t) {
  const o = { ...s };
  if (t) o.transports = JSON.parse(JSON.stringify(t));
  return o;
}
// pretty JSON as highlighted HTML (escaped); keys, strings, numbers and literals get a class
export function jsonHtml(v) {
  const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  return esc(JSON.stringify(v, null, 2)).replace(/(&#34;(?:[^&]|&(?!#34;))*&#34;)(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    (m, str, colon, lit) => str ? `<span class="${colon ? "jk" : "js"}">${str}</span>${colon || ""}` : lit ? `<span class="jl">${m}</span>` : `<span class="jn">${m}</span>`);
}
// Place a w×h card by an anchor rect inside a vw×vh viewport: below if it fits (else above, else the roomier side, shrinking
// the height), left edge aligned to the anchor but clamped so it never leaves the viewport.
export function place(a, w, h, vw, vh, m = 8, gap = 6) {
  w = Math.min(w, vw - 2 * m);
  const below = vh - a.bottom - gap - m, above = a.top - gap - m;
  let side = "below", room = below;
  if (h > below && above > below) { side = "above"; room = above; }
  const hh = Math.max(Math.min(h, room), Math.min(h, 140));
  let top = side === "below" ? a.bottom + gap : a.top - gap - hh;
  top = Math.min(Math.max(top, m), Math.max(m, vh - hh - m));
  const left = Math.min(Math.max(a.left, m), Math.max(m, vw - w - m));
  return { left, top, width: w, maxHeight: hh, side };
}

// ---- Direct connect: whatever a player typed or pasted -> a /join link ----
// `host`, `host:port`, `[v6]`, `[v6]:port` (port defaults to 15345) or a pasted https:// / wss:// / wt:// URL of a server's xpilot-edge
// (host and the URL's port, default 4433, locate the edge; `?port=` in it is the game port). Whitespace and other schemes are dropped.
// A pasted ws:// or wss:// URL whose path is /xpilot is an XPilot Infinity WebSocket listener (port default 15347, ws:// on 80, wss:// on 443).
// Returns { host, port, edge?: { port }, infinity?: { scheme } } or null. The link goes to XPilot Web with direct=1: listed servers use their published
// transports, unlisted ones only their own xpilot-edge, never this site's UDP relay.
export const GAME_PORT = 15345, EDGE_PORT = 4433;
const port16 = s => { const n = /^\d{1,5}$/.test(s || "") ? +s : NaN; return n >= 1 && n <= 65535 ? n : undefined; };
const v6ok = h => (/^[0-9A-Fa-f:]+$/.test(h) || /^[0-9A-Fa-f:]+(\.\d{1,3}){3}$/.test(h)) && (h.match(/:/g) || []).length >= 2 && (h.match(/:/g) || []).length <= 7 && !/:::/.test(h) && (h.match(/::/g) || []).length <= 1;
export function parseDirect(input) {
  let s = String(input ?? "").replace(/\s+/g, "");
  const sm = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//.exec(s), scheme = sm ? sm[1].toLowerCase() : "";
  const iws = (scheme === "ws" || scheme === "wss") && /^[^/?#]*\/xpilot\/?(?:[?#]|$)/i.test(s.slice(sm[0].length));
  if (sm) s = s.slice(sm[0].length);
  const query = new URLSearchParams((/\?([^#]*)/.exec(s) || [])[1] || "");
  s = s.replace(/[/?#].*$/, "").replace(/^[^@]*@/, "");
  if (!s) return null;
  let host, rest = "";
  if (s[0] === "[") {
    const m = /^\[([0-9A-Fa-f:.]+)\](?::(\d+))?$/.exec(s);
    if (!m || !v6ok(m[1])) return null;
    host = m[1].toLowerCase(); rest = m[2] ?? "";
  } else if ((s.match(/:/g) || []).length > 1) {
    if (!v6ok(s)) return null;   // bare IPv6: no port possible
    host = s.toLowerCase();
  } else {
    const i = s.indexOf(":"), h = i < 0 ? s : s.slice(0, i); rest = i < 0 ? "" : s.slice(i + 1);
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(h) || h.length > 253) return null;
    host = h.toLowerCase();
    if (i >= 0 && !rest) return null;
  }
  const p = rest === "" ? undefined : port16(rest);
  if (rest !== "" && p === undefined) return null;
  if (iws) return { host, port: p ?? 15347, infinity: { scheme } };
  if (/^(https|wss|wt)$/.test(scheme)) return { host, port: port16(query.get("port")) ?? GAME_PORT, edge: { port: p ?? EDGE_PORT } };
  return { host, port: p ?? GAME_PORT };
}
export function directHref(t) {
  return `/join?host=${encodeURIComponent(t.host)}&port=${t.port}&direct=1` + (t.edge ? `&edge=${encodeURIComponent(`${t.host.includes(":") ? `[${t.host}]` : t.host}:${t.edge.port}`)}` : "")
    + (t.infinity ? `&proto=infinity&scheme=${t.infinity.scheme}` : "");
}
