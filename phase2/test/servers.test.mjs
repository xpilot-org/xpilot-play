// /servers.json: parse a recorded meta list from a fake meta server.   node test/servers.test.mjs
import assert from "node:assert/strict"; import net from "node:net";
import { createAllowlist } from "../gateway/allowlist.mjs";
const LIST = `4.5.5:157.230.15.236:15345:0:Tournament: 80x 80:Ken Ronny Schouten:ok:9:14::yes:33303:0:0:157.230.15.236:=9:0
4.7.3ng:gombert.local:15345:1:New Dark Hell-Next Generation:200x200:PeaceMaker, poly by Throat:ok:16:50:Whd=whd@gombert.local:yes:674304:0:0:76.33.235.226:=15:0
4.5.5:72.220.103.204:15349:0:Fishtank III:140x110:Insectoid:ok:28:14::no:38422367:0:0:68.6.180.22:=28:0
`;
const meta = net.createServer(s => s.end(LIST)).listen(0, "127.0.0.1"); await new Promise(r => meta.once("listening", r));
const a = createAllowlist({ meta: `127.0.0.1:${meta.address().port}`, metaAliases: [], log: () => {} });
await a.refresh();
const { servers } = a.servers;
assert.equal(servers.length, 3);
assert.deepEqual(servers.map(s => [s.map, s.join, s.port, s.users, s.bases]), [
  ["Tournament", "157.230.15.236", 15345, 0, 9], ["New Dark Hell-Next Generation", "76.33.235.226", 15345, 1, 16], ["Fishtank III", "72.220.103.204", 15349, 0, 28]]);
assert.deepEqual(servers[1].players, ["Whd"]);
assert.equal(a.check(2, "76.33.235.226", 15345), 0);   // join targets are allowed
assert.notEqual(a.check(2, "1.2.3.4", 15345), 0);
console.log("ok"); process.exit(0);
