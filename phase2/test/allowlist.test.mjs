// Unit check of the gateway destination policy against the live meta server (needs TCP 4401 out).
//   node test/allowlist.test.mjs
import assert from "node:assert/strict";
import { createAllowlist } from "../gateway/allowlist.mjs";
const a = createAllowlist({ log: () => {} });
await a.refresh();
assert.ok(a.size > 0, "meta list fetched");
assert.equal(a.check(1, "meta.xpilot.org", 4401), 0);
assert.equal(a.check(1, "meta2.xpilot.org", 4401), 0);
assert.notEqual(a.check(1, "example.com", 80), 0);
assert.notEqual(a.check(1, "meta.xpilot.org", 22), 0);
assert.notEqual(a.check(2, "1.2.3.4", 15345), 0);
assert.notEqual(a.check(2, "8.8.8.8", 53), 0);
console.log(`ok: ${a.size} UDP destinations from the meta list`);
process.exit(0);
