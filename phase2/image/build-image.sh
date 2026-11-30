#!/bin/bash
# Host side: assemble out/root.tar (from collect.sh) into a minimal rootfs and pack it as a
# zstd-compressed EROFS image (same format unkernel's own distro images use).
set -euo pipefail
cd "$(dirname "$0")"
R=out/rootfs; rm -rf "$R"; mkdir -p "$R"
tar -xf out/root.tar -C "$R"
cd "$R"
ln -s usr/lib lib; ln -s usr/bin bin; ln -s usr/sbin sbin; mkdir -p usr/sbin; ln -s dash usr/bin/sh   # Xorg runs xkbcomp via /bin/sh
mkdir -p tmp var/log var/lib/xkb dev proc sys root home/pilot etc/X11 run
chmod 1777 tmp
for d in misc 75dpi 100dpi; do cp ../fonts.dir.$d usr/share/fonts/X11/$d/fonts.dir; done
cat > etc/passwd <<'P'
root:x:0:0:root:/root:/bin/false
pilot:x:1000:1000:XPilot pilot:/home/pilot:/bin/false
P
printf 'root:x:0:\npilot:x:1000:\n' > etc/group
printf 'hosts: files dns\npasswd: files\ngroup: files\n' > etc/nsswitch.conf
printf '127.0.0.1 localhost\n' > etc/hosts
printf 'multi on\n' > etc/host.conf
ln -s ../tmp/resolv.conf etc/resolv.conf          # filled in from the base system at start
cp ../../xorg.conf etc/X11/xorg.conf
cp ../../xpilotrc root/.xpilotrc; cp ../../xpilotrc home/pilot/.xpilotrc
# licences: Debian copyright files of every shipped package (packages.sh), XPilot's GPL-2.0 text
tar -xf ../copyright.tar
mkdir -p usr/share/doc/xpilot-play
cp ../packages.txt usr/share/doc/xpilot-play/debian-packages.txt
cp ../../../../LICENSE usr/share/doc/xpilot-play/LICENSE   # GPL-2.0, as XPilot itself
cat > usr/share/doc/xpilot-play/README <<'N'
Classic XPilot 4.5.5 (GPL-2.0) built for aarch64, plus Xorg and libraries from Debian 13 "trixie"
(arm64) listed with versions in debian-packages.txt; each package's licence is in
/usr/share/doc/<package>/copyright. Corresponding source: https://snapshot.debian.org/ for the
Debian packages, and https://github.com/xpilot-org/xpilot-play for XPilot and the build scripts.
N
echo "xpilot-play guest image (classic XPilot 4.5.5 + Xorg fbdev/evdev, Debian 13 arm64 files)" > etc/xpilot-play-release
cd ../..
mkfs.erofs -zzstd,level=19 -Efragments,dedupe -C262144 -Lxpilotroot -T0 --all-root out/xpilot-root.erofs out/rootfs >/dev/null
ls -l out/xpilot-root.erofs; du -sh out/rootfs
