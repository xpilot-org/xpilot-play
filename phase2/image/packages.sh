#!/bin/sh
# Runs in the Debian guest (after collect.sh): which Debian packages the shipped files come from,
# with versions, for THIRD-PARTY notices / GPL source offers (sources: snapshot.debian.org).
tar -tf /mnt/out/root.tar | sed 's|^\.*/*|/|' > /tmp/list.abs
# dpkg -S wants the path as installed; merged-/usr means /lib -> /usr/lib aliases
while read -r f; do [ -d "$f" ] && continue; echo "$f"; echo "$f" | sed 's|^/usr/lib/|/lib/|;s|^/usr/bin/|/bin/|'; done < /tmp/list.abs \
  | xargs -r dpkg -S 2>/dev/null | grep -v '^diversion' | cut -d: -f1 | tr ',' '\n' | sed 's/ //g' | sort -u > /tmp/pkgs
xargs -r dpkg-query -W -f='${Package} ${Version} ${Source}\n' < /tmp/pkgs | sort -u > /mnt/out/packages.txt
# their copyright/licence files ship inside the image (usr/share/doc/<pkg>/copyright)
cut -d' ' -f1 /mnt/out/packages.txt | sed 's|^|usr/share/doc/|; s|$|/copyright|' | (cd / && xargs -r ls -d 2>/dev/null) > /tmp/cr.list
(cd / && tar -chf /mnt/out/copyright.tar -T /tmp/cr.list)
wc -l /mnt/out/packages.txt /tmp/cr.list
