// One-time: create a persistent data disk and install a minimal X11 stack into the Debian guest.
import { createKernel, fetchDistro, directBackend, bundledBoot, createImageFromKwsparse, openDisk } from "unkernel/node";
import { readFileSync, existsSync } from "node:fs";
process.chdir(new URL(".", import.meta.url).pathname);   // paths below are relative to proto/
const DATA = "data.img";
if (!existsSync(DATA)) {
  const mod = await WebAssembly.compile(readFileSync(new URL("../node_modules/unkernel/dist/unkernel.wasm", import.meta.url)));
  const r = await createImageFromKwsparse(DATA, bundledBoot(mod).datadisk);
  console.log("created", DATA, r.size / 1048576, "MiB");
}
const vm = await createKernel({ distro: await fetchDistro("debian"), net: directBackend(), disks: [await openDisk(DATA)], memoryMiB: 1024 });
const run = async (cmd) => { const t = Date.now(); const r = await vm.exec("bash", ["-c", cmd], { user: "root" });
  console.log(`$ ${cmd}\n${r.stdout}${r.stderr}[exit ${r.exitCode}, ${((Date.now() - t) / 1000).toFixed(1)}s]`); return r; };
await run("df -h / /data | tail -2");
await run("apt-get update -qq 2>&1 | tail -1");
await run("DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends xserver-xorg-core xserver-xorg-video-fbdev xserver-xorg-input-evdev xfonts-base xfonts-75dpi xfonts-100dpi x11-xserver-utils libxext6 xauth 2>&1 | tail -3");
await run("ls /usr/lib/xorg/modules/drivers/ /usr/lib/xorg/modules/input/; du -sh /data 2>/dev/null");
await vm.sync();
await vm.exec("poweroff", [], { user: "root" }).catch(() => {});
await Promise.race([vm.exited, new Promise(r => setTimeout(r, 5000))]);
process.exit(0);
