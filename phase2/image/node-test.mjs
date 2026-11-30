// Node check of the slim image: base system + xpilot-root.erofs, join a server, screenshot.
import { createKernel, directBackend, openDisk, nodeFs, domCodeToLinux } from "unkernel/node";
import { writeFileSync } from "node:fs"; import { execFileSync } from "node:child_process";
process.chdir(new URL(".", import.meta.url).pathname);   // paths below are relative to image/
const t0 = Date.now();
const vm = await createKernel({ net: directBackend(), disks: [await openDisk("out/xpilot-root.erofs", { readOnly: true })],
  display: { width: 1024, height: 768 }, memoryMiB: 256, mounts: { "/mnt/img": nodeFs("../web") } });
const r = await vm.exec("sh", ["-c", `cp /mnt/img/start.sh /start.sh; sh /start.sh Slim ${process.argv[2]}; sleep 8; echo ---; cat /xp-xorg.log | tail -15; tail -20 /xp/var/log/Xorg.0.log; tail -3 /xp-client.log`]);
console.log(r.stdout, r.stderr, `${(Date.now() - t0) / 1000}s`);
const k = c => { vm.evdev.key(domCodeToLinux(c), true); vm.evdev.key(domCodeToLinux(c), false); };
vm.evdev.key(domCodeToLinux("ShiftLeft"), true); for (let i = 0; i < 8; i++) { k("KeyA"); k("Enter"); await new Promise(r => setTimeout(r, 80)); }
const f = vm.frame(); writeFileSync("/tmp/slim.rgba", f.data);
execFileSync("python3", ["-c", `from PIL import Image;Image.frombytes('RGBA',(${f.width},${f.height}),open('/tmp/slim.rgba','rb').read()).convert('RGB').save('out/node-slim.png')`]);
process.exit(0);
