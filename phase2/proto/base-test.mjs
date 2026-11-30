import { createKernel, directBackend } from "unkernel/node";
const vm = await createKernel({ net: directBackend(), display: { width: 1024, height: 768 }, memoryMiB: 256 });
const r = await vm.exec("sh", ["-c", "id; cat /proc/filesystems | grep -E 'erofs|ext4|tmpfs|overlay'; busybox 2>&1 | head -2; for c in chroot mount setsid nohup ip udhcpc mknod; do command -v $c; done; ip -4 addr | grep inet; cat /etc/resolv.conf; ls /dev | tr '\\n' ' '; mount | head; cat /proc/cmdline"]);
console.log(r.stdout, r.stderr, r.exitCode);
process.exit(0);
