// /servers.json + reachability/compatibility probing, offline:   node test/servers.test.mjs
import assert from "node:assert/strict"; import net from "node:net"; import dgram from "node:dgram";
import { createAllowlist, contactProbe, CONTACT_PACKET } from "../gateway/allowlist.mjs";
// 1. contactProbe against a fake game server that answers like src/server/contact.c
const game = dgram.createSocket("udp4");
game.on("message", (m, r) => { assert.deepEqual(m, CONTACT_PACKET); game.send(Buffer.from([0x45, 0x01, 0xf4, 0xed, 0x31, 0x00]), r.port, r.address); });
await new Promise(r => game.bind(0, "127.0.0.1", r));
const ok = await contactProbe("127.0.0.1", game.address().port, 1000);
assert.equal(ok.status, 0); assert.equal(ok.version, "4501");
assert.equal(await contactProbe("127.0.0.1", 9, 400), null);          // nothing listening -> unreachable
game.close();
// 2. list parsing + filtering with a fake meta and a fake prober
const LIST = `4.5.5:157.230.15.236:15345:0:Tournament: 80x 80:Ken Ronny Schouten:ok:9:14::yes:33303:0:0:157.230.15.236:=9:0
4.7.3ng:gombert.local:15345:1:New Dark Hell-Next Generation:200x200:PeaceMaker, poly by Throat:ok:16:50:Whd=whd@gombert.local:yes:674304:0:0:76.33.235.226:=15:0
4.5.5:72.220.103.204:15349:0:Fishtank III:140x110:Insectoid:ok:28:14::no:38422367:0:0:68.6.180.22:=28:0
3.8.0:1.2.3.4:15345:0:Old:100x100:x:ok:8:14::no:1:0:0:1.2.3.4:=8:0
`;
const meta = net.createServer(s => s.end(LIST)).listen(0, "127.0.0.1"); await new Promise(r => meta.once("listening", r));
const replies = { "157.230.15.236": { status: 0, rtt: 3 }, "76.33.235.226": { status: 0, rtt: 90 }, "1.2.3.4": { status: 0x0c, rtt: 50 } };
const a = createAllowlist({ meta: `127.0.0.1:${meta.address().port}`, metaAliases: [], log: () => {}, probe: async h => replies[h] ?? null,
  locate: async list => { for (const v of list) v.city = v.join === "157.230.15.236" ? "Amsterdam, NL" : ""; } });
await a.refresh();
const { servers } = a.servers;
assert.equal(servers[0].city, "Amsterdam, NL");
assert.equal(servers[1].city, "");
assert.deepEqual(servers.map(s => [s.map, s.join, s.port, s.reachable, s.compatible]), [
  ["Tournament", "157.230.15.236", 15345, true, true], ["New Dark Hell-Next Generation", "76.33.235.226", 15345, true, true],
  ["Fishtank III", "72.220.103.204", 15349, false, false], ["Old", "1.2.3.4", 15345, true, false]]);
assert.match(servers[3].reason, /version/);
assert.deepEqual(servers[1].players, ["Whd"]);
assert.equal(a.check(2, "76.33.235.226", 15345), 0);                // reachable join targets are allowed
assert.notEqual(a.check(2, "72.220.103.204", 15349), 0);            // unreachable ones are not
console.log("ok"); process.exit(0);
