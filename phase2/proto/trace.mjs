// Record every file Xorg + xpilot touch inside the Debian guest, to build a minimal root image.
import { createKernel, fetchDistro, directBackend, openDisk, nodeFs, domCodeToLinux } from "unkernel/node";
import { mkdirSync } from "node:fs";
process.chdir(new URL(".", import.meta.url).pathname);   // paths below are relative to proto/
const SERVER = process.argv[2];
mkdirSync("trace-out", { recursive: true });
const vm = await createKernel({ distro: await fetchDistro("debian"), net: directBackend(), disks: [await openDisk("data.img")],
  display: { width: 1024, height: 768 }, memoryMiB: 1024, mounts: { "/mnt/out": nodeFs("./trace-out"), "/mnt/cfg": nodeFs("./guest") } });
const run = async (cmd, user = "root") => { const r = await vm.exec("bash", ["-c", cmd], { user }); console.log(`$ ${cmd.slice(0, 100)}\n${r.stdout.slice(-1500)}${r.stderr.slice(-800)}[exit ${r.exitCode}]`); return r; };
await run("command -v strace || (apt-get install -y -qq strace >/dev/null 2>&1; command -v strace)");
await run("cp /mnt/cfg/xorg.conf /etc/X11/xorg.conf; rm -f /tmp/*.trace; (strace -f -qq -e trace=%file,execve -o /tmp/xorg.trace Xorg :0 -nolisten tcp -novtswitch -sharevts -keeptty -noreset -config /etc/X11/xorg.conf >/tmp/xorg.out 2>&1 </dev/null &); for i in $(seq 200); do [ -e /tmp/.X11-unix/X0 ] && break; sleep 0.2; done; DISPLAY=:0 strace -f -qq -e trace=%file,execve -o /tmp/xset.trace xset r off; echo X up");
await run(`(DISPLAY=:0 strace -f -qq -e trace=%file,execve -o /tmp/xpj.trace /opt/xpilot/bin/xpilot -name Trace -join ${SERVER} -geometry 1024x768+0+0 >/tmp/xp1.log 2>&1 </dev/null &); sleep 12; echo`, "user");
const key = (c, d) => vm.evdev.key(domCodeToLinux(c), d);
key("KeyM", true); key("KeyM", false); await new Promise(r => setTimeout(r, 1500)); key("Escape", true); key("Escape", false);
await run("pkill -f 'xpilot -name Trace'; sleep 1; (DISPLAY=:0 strace -f -qq -e trace=%file,execve -o /tmp/xpw.trace /opt/xpilot/bin/xpilot -name Trace2 -geometry 1024x768+0+0 >/tmp/xp2.log 2>&1 </dev/null &); sleep 10; pkill -f 'xpilot -name Trace2'; sleep 1; pkill Xorg; sleep 2", "root");
await run(String.raw`cat /tmp/*.trace | grep -v ENOENT | grep -oE '"/[^"]+"' | tr -d '"' | sort -u > /mnt/out/files.txt; wc -l /mnt/out/files.txt; cp /tmp/*.trace /mnt/out/; dpkg -L xserver-xorg-core | grep -c . `);
await vm.exec("poweroff", [], { user: "root" }).catch(() => {});
await Promise.race([vm.exited, new Promise(r => setTimeout(r, 3000))]); process.exit(0);
