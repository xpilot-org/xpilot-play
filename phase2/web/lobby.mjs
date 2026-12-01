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
export const transportFlags = t => ({ wt: !!(t && t.webtransport), ws: !!(t && t.websocket) });
export function transportTag(t) { const f = transportFlags(t); return (f.wt ? "+wt" : "") + (f.ws ? "+ws" : ""); }
export function transportTip(t) {
  const f = transportFlags(t), a = [];
  if (f.wt) a.push("direct WebTransport (+wt)"); if (f.ws) a.push("direct WebSocket (+ws)");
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
