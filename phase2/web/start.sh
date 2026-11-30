#!/bin/sh
# Runs in unkernel's base system (busybox, root). Mounts the xpilot root image and starts Xorg + xpilot in it.
# usage: start.sh <name> [server[:port]]   (no server => welcome screen with the meta server list)
NAME="${1:-pilot}"; SERVER="$2"; R=/xp
DEV=$(for d in /dev/wd?; do [ -b "$d" ] && echo "$d"; done | tail -1)
mkdir -p $R && mount -t erofs -o ro "$DEV" $R || exit 1
mount -t tmpfs tmpfs $R/tmp; mount -t tmpfs tmpfs $R/var/log; mount -t tmpfs tmpfs $R/var/lib/xkb; mount -t tmpfs tmpfs $R/run
mount --bind /dev $R/dev; mount --bind /proc $R/proc; mount --bind /sys $R/sys
cp /etc/resolv.conf $R/tmp/resolv.conf
chroot $R /usr/lib/xorg/Xorg :0 -nolisten tcp -novtswitch -sharevts -keeptty -noreset -config /etc/X11/xorg.conf </dev/null >/xp-xorg.log 2>&1 &
i=0; while [ ! -e $R/tmp/.X11-unix/X0 ] && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
DISPLAY=:0 chroot $R /usr/bin/xset r off
JOIN=""; case "$SERVER" in "") ;; *:*) JOIN="-join -port ${SERVER##*:} ${SERVER%:*}" ;; *) JOIN="-join $SERVER" ;; esac
setsid sh -c "while true; do HOME=/home/pilot DISPLAY=:0 chroot $R /opt/xpilot/bin/xpilot -name '$NAME' -user '$NAME' -geometry 1024x768+0+0 $JOIN; sleep 1; done" </dev/null >/xp-client.log 2>&1 &
echo "xpilot started on $DEV"
