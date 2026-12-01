// lobby helpers (transport matching, tags, merged JSON, popover placement), offline:   node test/lobby.test.mjs
import assert from "node:assert/strict";
import { transportIndex, transportsFor, transportTag, transportTip, mergedInfo, jsonHtml, place } from "../web/lobby.mjs";
const T = { webtransport: "https://game1.xpilot.org:4433/udp", certHashSha256: "abc=", websocket: "wss://game1.xpilot.org:4433/udp" };
const meta2 = [
  { host: "game1.xpilot.org", ip: "157.230.15.236", port: 15345, transports: T },
  { host: "game1.xpilot.org", ip: "157.230.15.236", port: 15346, transports: { webtransport: "https://x/udp" } },
  { host: "72.220.103.204", ip: "68.6.180.22", port: 15345 },                       // no transports
  { host: "ws.example", ip: "9.9.9.9", port: 15345, transports: { websocket: "wss://ws.example/udp" } },
];
const idx = transportIndex(meta2);
// match by (host, port) and by (ip, port), either side
assert.equal(transportsFor(idx, { host: "game1.xpilot.org", join: "157.230.15.236", port: 15345 }), T);
assert.equal(transportsFor(idx, { host: "157.230.15.236", join: "157.230.15.236", port: 15345 }), T);
assert.equal(transportsFor(idx, { host: "GAME1.xpilot.org", port: 15345 }), T);
assert.equal(transportsFor(idx, { host: "game1.xpilot.org", join: "157.230.15.236", port: 9999 }), null);   // port must match
assert.equal(transportsFor(idx, { host: "72.220.103.204", join: "72.220.103.204", ip: "68.6.180.22", port: 15345 }), null);
assert.equal(transportsFor(new Map(), { host: "a", port: 1 }), null);
assert.deepEqual([transportIndex(null).size, transportIndex([{ host: "a" }, null]).size], [0, 0]);   // garbage in, nothing out
// tags
assert.equal(transportTag(T), "+wt+ws"); assert.equal(transportTag({ webtransport: "x" }), "+wt");
assert.equal(transportTag({ websocket: "x" }), "+ws"); assert.equal(transportTag(null), ""); assert.equal(transportTag({}), "");
assert.match(transportTip(T), /WebTransport.*WebSocket/); assert.equal(transportTip(null), "");
// merged JSON keeps every servers.json field and adds transports (as a copy)
const s = { version: "4.5.5", host: "game1.xpilot.org", port: 15345, map: "Tournament", reachable: true };
const m = mergedInfo(s, T);
assert.deepEqual({ ...m, transports: undefined }, { ...s, transports: undefined }); assert.deepEqual(m.transports, T); assert.notEqual(m.transports, T);
assert.equal("transports" in mergedInfo(s, null), false);
// highlighted JSON: escaped, and round-trips to the same text
const h = jsonHtml({ map: "<b>&\"x\"</b>", n: 12, f: 1.5, ok: true, z: null, arr: ["a"] });
assert.ok(!h.includes("<b>")); assert.match(h, /class="jk"/);
assert.equal(h.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)), JSON.stringify({ map: "<b>&\"x\"</b>", n: 12, f: 1.5, ok: true, z: null, arr: ["a"] }, null, 2));
// placement never leaves the viewport
const vw = 1000, vh = 700, inside = p => p.left >= 8 && p.top >= 8 && p.left + p.width <= vw - 8 && p.top + p.maxHeight <= vh - 8;
for (const a of [{ left: 10, right: 30, top: 100, bottom: 120 }, { left: 970, right: 990, top: 100, bottom: 120 }, { left: 500, right: 520, top: 660, bottom: 680 },
                 { left: 985, right: 999, top: 690, bottom: 699 }, { left: 0, right: 20, top: 0, bottom: 20 }]) {
  const p = place(a, 460, 500, vw, vh); assert.ok(inside(p), JSON.stringify([a, p]));
}
assert.equal(place({ left: 500, right: 520, top: 660, bottom: 680 }, 460, 500, vw, vh).side, "above");
assert.equal(place({ left: 500, right: 520, top: 100, bottom: 120 }, 460, 300, vw, vh).side, "below");
assert.equal(place({ left: 10, right: 20, top: 10, bottom: 20 }, 460, 300, 320, 400).width, 304);          // narrow viewport shrinks the card
console.log("ok");

// ---- Direct connect parsing ----
import { parseDirect, directHref } from "../web/lobby.mjs";
const pd = s => parseDirect(s);
assert.deepEqual(pd("  Play.Example.org  "), { host: "play.example.org", port: 15345 });
assert.deepEqual(pd("10.0.0.5:15346"), { host: "10.0.0.5", port: 15346 });
assert.deepEqual(pd("[2001:db8::1]:16000"), { host: "2001:db8::1", port: 16000 });
assert.deepEqual(pd("[::1]"), { host: "::1", port: 15345 });
assert.deepEqual(pd("fe80::1"), { host: "fe80::1", port: 15345 });
assert.deepEqual(pd("xpilot://srv.example:15345/"), { host: "srv.example", port: 15345 });
assert.deepEqual(pd("http://srv.example:15346"), { host: "srv.example", port: 15346 });                          // not an edge URL
assert.deepEqual(pd("https://edge.example.org"), { host: "edge.example.org", port: 15345, edge: { port: 4433 } });
assert.deepEqual(pd("https://edge.example.org:8443/udp?port=15346"), { host: "edge.example.org", port: 15346, edge: { port: 8443 } });
assert.deepEqual(pd("wss://user@[::1]:9443"), { host: "::1", port: 15345, edge: { port: 9443 } });
for (const bad of ["", "  ", "host:", "host:0", "host:65536", "host:abc", "-x.org", "ho_st", "[abc]", "[::1", "https://", ":15345", "x:1:2", "a.b:15345:7"]) assert.equal(pd(bad), null, `reject ${JSON.stringify(bad)}`);
assert.equal(directHref(pd("Srv.Example:15346")), "/join?host=srv.example&port=15346&direct=1");
assert.equal(directHref(pd("https://e.example:8443?port=15346")), "/join?host=e.example&port=15346&direct=1&edge=e.example%3A8443");
assert.equal(directHref(pd("wss://[::1]")), "/join?host=%3A%3A1&port=15345&direct=1&edge=%5B%3A%3A1%5D%3A4433");
// XPilot Infinity WebSocket listeners: a pasted ws(s)://…/xpilot
assert.deepEqual(pd("wss://xp.example/xpilot"), { host: "xp.example", port: 15347, infinity: { scheme: "wss" } });
assert.deepEqual(pd("ws://88.90.223.79:15347/xpilot/"), { host: "88.90.223.79", port: 15347, infinity: { scheme: "ws" } });
assert.deepEqual(pd("wss://[2001:db8::1]:443/xpilot"), { host: "2001:db8::1", port: 443, infinity: { scheme: "wss" } });
assert.deepEqual(pd("wss://e.example:4433/udp"), { host: "e.example", port: 15345, edge: { port: 4433 } });   // an edge stays an edge
assert.equal(directHref(pd("wss://xp.example:8443/xpilot")), "/join?host=xp.example&port=8443&direct=1&proto=infinity&scheme=wss");
assert.equal(directHref(pd("ws://127.0.0.1:15347/xpilot")), "/join?host=127.0.0.1&port=15347&direct=1&proto=infinity&scheme=ws");
import { transportFlags } from "../web/lobby.mjs";
assert.deepEqual(transportFlags({ websocket: "wss://h:15347/xpilot" }), { wt: false, ws: true, iws: true });
assert.deepEqual(transportFlags({ websocket: "wss://h:4433/udp" }), { wt: false, ws: true, iws: false });
assert.equal(transportTag({ infinity: "wss://h:15347/xpilot" }), "+ws");
assert.match(transportTip({ infinity: "wss://h:15347/xpilot" }), /XPilot Infinity WebSocket/);
console.log("lobby direct-connect parsing ok");
