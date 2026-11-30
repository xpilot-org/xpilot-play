#!/bin/bash
# Runs INSIDE the provisioned Debian guest (aarch64). Writes /mnt/out/root.tar with the minimal
# file set for Xorg (fbdev+evdev, no GLX/glamor) + xkbcomp + xset + xpilot, all paths canonical (/usr/...).
set -e
BINS="/usr/bin/dash /usr/lib/xorg/Xorg /usr/bin/xkbcomp /usr/bin/xset /opt/xpilot/bin/xpilot"
MODS="/usr/lib/xorg/modules/drivers/fbdev_drv.so /usr/lib/xorg/modules/input/evdev_drv.so
      /usr/lib/xorg/modules/libfbdevhw.so /usr/lib/xorg/modules/libshadow.so /usr/lib/xorg/modules/libshadowfb.so"
canon() { local d; d=$(realpath "$(dirname "$1")"); echo "$d/$(basename "$1")"; }
{
  for f in $BINS $MODS; do canon "$f"; ldd "$f" | grep -oE '/[^ ]+' | while read -r l; do canon "$l"; done; done
  echo /usr/lib/xorg/protocol.txt; echo /etc/ld.so.cache
  find /usr/share/X11/xkb /usr/share/X11/locale/C -type f
  for f in /usr/share/X11/locale/locale.alias /usr/share/X11/locale/locale.dir /usr/share/X11/XErrorDB; do [ -e $f ] && echo $f; done
  for d in misc 75dpi 100dpi; do
    echo /usr/share/fonts/X11/$d/fonts.alias
    find /usr/share/fonts/X11/$d -name '*ISO8859-1.pcf.gz' -o -name 'cursor.pcf.gz'
    awk 'NR>1{print $1}' /usr/share/fonts/X11/$d/fonts.dir | sed "s|^|/usr/share/fonts/X11/$d/|" > /tmp/all.$d
  done
} | sort -u > /tmp/list
grep -v '^$' /tmp/list | sed 's|^/||' > /tmp/list.rel
cd / && tar -chf /mnt/out/root.tar -T /tmp/list.rel
# fonts.dir trimmed to the files we ship
for d in misc 75dpi 100dpi; do
  awk -v d="/usr/share/fonts/X11/$d/" 'NR>1{ if (system("test -e " d $1)==0) print }' /usr/share/fonts/X11/$d/fonts.dir \
    | grep -E 'ISO8859-1\.pcf\.gz|^cursor\.pcf\.gz' > /tmp/fd.$d || true
  { wc -l < /tmp/fd.$d; cat /tmp/fd.$d; } > /mnt/out/fonts.dir.$d
done
wc -l /tmp/list; ls -l /mnt/out/root.tar
sh /mnt/img/packages.sh
