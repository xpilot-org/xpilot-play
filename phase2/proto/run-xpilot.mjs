// Prototype: classic XPilot X11 client inside unkernel (Linux in wasm), in Node.
// Xorg (fbdev + evdev) draws on the guest's /dev/fb0; we read frames with vm.frame() and inject keys via vm.evdev.
import { createKernel, fetchDistro, directBackend, openDisk, nodeFs, domCodeToLinux } from "unkernel/node";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
process.chdir(new URL(".", import.meta.url).pathname);   // paths below are relative to proto/
const SERVER = process.argv[2] || "172.20.0.2";
const OUT = process.argv[3] || "shots";
execFileSync("mkdir", ["-p", OUT]);
const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
const vm = await createKernel({
  distro: await fetchDistro("debian"), net: directBackend(), disks: [await openDisk("data.img")],
  display: { width: 1024, height: 768 }, memoryMiB: 1024,
  mounts: { "/mnt/xp": nodeFs("../arm64/out"), "/mnt/cfg": nodeFs("./guest") },
});
console.log("booted", T());
const run = async (cmd, user = "root") => { const r = await vm.exec("bash", ["-c", cmd], { user });
  console.log(`$ ${cmd.slice(0, 120)}\n${r.stdout}${r.stderr}[exit ${r.exitCode}] ${T()}`); return r; };
const save = (name) => { const f = vm.frame(); if (!f) return console.log("no frame");
  const raw = `${OUT}/${name}.rgba`; writeFileSync(raw, f.data);
  execFileSync("python3", ["-c", `from PIL import Image;Image.frombytes('RGBA',(${f.width},${f.height}),open('${raw}','rb').read()).convert('RGB').save('${OUT}/${name}.png')`]);
  execFileSync("rm", [raw]); console.log("saved", name, T()); };

await run("cat /proc/bus/input/devices | grep -E 'Name|Handlers'; ls /dev/tty0 /dev/tty1 2>&1 | tr '\\n' ' '");
await run("mkdir -p /opt/xpilot/bin /opt/xpilot/lib && cp /mnt/xp/bin/* /opt/xpilot/bin/ && rm -rf /opt/xpilot/lib/xpilot && cp -r /mnt/xp/lib /opt/xpilot/lib/xpilot && cp /mnt/cfg/xorg.conf /etc/X11/xorg.conf && ldd /opt/xpilot/bin/xpilot | grep -c 'not found'");
// Xorg on the framebuffer
await run("(Xorg :0 -nolisten tcp -novtswitch -sharevts -keeptty -noreset -config /etc/X11/xorg.conf > /tmp/xorg.out 2>&1 &) ; for i in $(seq 100); do [ -e /tmp/.X11-unix/X0 ] && break; sleep 0.2; done; ls /tmp/.X11-unix; tail -3 /var/log/Xorg.0.log");
await run("DISPLAY=:0 xset r off; DISPLAY=:0 xdpyinfo 2>/dev/null | grep -E 'dimensions|depth of root' ; echo ok");
console.log("server", SERVER);
await run(`(DISPLAY=:0 /opt/xpilot/bin/xpilot -name Wasm -join ${SERVER} -geometry 1024x768+0+0 > /tmp/xp.log 2>&1 &); sleep 8; cat /tmp/xp.log | tail -5`, "user");
save("01-joined");
await new Promise(r => setTimeout(r, 4000)); save("02-later");
// keys: hold Shift (thrust), tap 'a' (turn), Enter (fire)
console.log("keyboardOpen", vm.evdev.keyboardOpen);
const key = (code, down) => vm.evdev.key(domCodeToLinux(code), down);
const kt = Date.now();
key("ShiftLeft", true);
for (let i = 0; i < 12; i++) { key("KeyA", true); await new Promise(r => setTimeout(r, 60)); key("KeyA", false); key("Enter", true); await new Promise(r => setTimeout(r, 40)); key("Enter", false); }
save("03-flying"); key("ShiftLeft", false);
// key->pixel: press 'm' (talk window) and poll frames for the white border row
const lat = [];
for (let n = 0; n < 5; n++) {
  const probe = () => { const f = vm.frame(); if (!f) return 0; let c = 0; const w = f.width;
    for (let y = 561; y < 569; y++) for (let x = 300; x < 900; x++) { const i = (y * w + x) * 4; if (f.data[i] > 200 && f.data[i + 1] > 200 && f.data[i + 2] > 200) c++; } return c; };
  const t = performance.now(); key("KeyM", true); key("KeyM", false); let hit = null;
  while (performance.now() - t < 3000) { if (probe() > 300) { hit = performance.now() - t; break; } await new Promise(r => setTimeout(r, 5)); }
  lat.push(hit && Math.round(hit)); if (n === 0) save("04-talk");
  key("Escape", true); key("Escape", false); await new Promise(r => setTimeout(r, 800));
}
console.log("key->pixel ms (talk window, in-wasm X server):", lat);
await run("top -b -n1 | head -15; cat /tmp/xp.log | tail -3");
console.log("stats", JSON.stringify(vm.stats()).slice(0, 600));
await vm.exec("poweroff", [], { user: "root" }).catch(() => {});
await Promise.race([vm.exited, new Promise(r => setTimeout(r, 3000))]);
process.exit(0);
