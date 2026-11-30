// Boot the provisioned Debian guest and run collect.sh in it (writes image/out/root.tar).
import { createKernel, fetchDistro, openDisk, nodeFs } from "unkernel/node";
import { mkdirSync } from "node:fs";
process.chdir(new URL(".", import.meta.url).pathname);   // paths below are relative to image/
mkdirSync("out", { recursive: true });
const vm = await createKernel({ distro: await fetchDistro("debian"), disks: [await openDisk("../proto/data.img")], memoryMiB: 1024,
  mounts: { "/mnt/out": nodeFs("./out"), "/mnt/img": nodeFs(".") } });
const r = await vm.exec("bash", ["/mnt/img/collect.sh"], { user: "root" });
console.log(r.stdout, r.stderr, "exit", r.exitCode);
await vm.exec("poweroff", [], { user: "root" }).catch(() => {}); process.exit(0);
