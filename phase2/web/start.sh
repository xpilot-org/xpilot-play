#!/bin/sh
# Runs in unkernel's base system (busybox, root). Mounts the xpilot root image, starts Xorg once, then runs ONE
# client session in the background. The page polls /xp-exit (the client's exit status) to return to the list.
# usage: start.sh <name> [server[:port]] [classic|ng|bp]   (no server => the client's own welcome/server screen)
# Disks (index.html order): xpilot-root.erofs, then optionally xpilot-ng.erofs and bloodspilot.erofs (the last ones).
NAME="${1:-pilot}"; SERVER="$2"; CLIENT="${3:-classic}"; R=/xp
set -- $(for d in /dev/wd?; do [ -b "$d" ] && echo "$d"; done)
if [ $# -ge 3 ]; then eval "DEV=\${$(($# - 2))} NG=\${$(($# - 1))} BP=\${$#}"; else eval "DEV=\${$#}"; fi
if [ ! -e $R/tmp/.X11-unix/X0 ]; then                               # first session: mounts + Xorg
  mkdir -p $R && mount -t erofs -o ro "$DEV" $R || exit 1
  mount -t tmpfs tmpfs $R/tmp; mount -t tmpfs tmpfs $R/var/log; mount -t tmpfs tmpfs $R/var/lib/xkb; mount -t tmpfs tmpfs $R/run
  mount --bind /dev $R/dev; mount --bind /proc $R/proc; mount --bind /sys $R/sys
  cp /etc/resolv.conf $R/tmp/resolv.conf
  chroot $R /usr/lib/xorg/Xorg :0 -nolisten tcp -novtswitch -sharevts -keeptty -noreset -config /etc/X11/xorg.conf </dev/null >/xp-xorg.log 2>&1 &
  i=0; while [ ! -e $R/tmp/.X11-unix/X0 ] && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
  DISPLAY=:0 chroot $R /usr/bin/xset r off
fi
case "$CLIENT" in                                                    # extra client disks, mounted on first use
  ng) grep -q " $R/run/ng " /proc/mounts || { mkdir -p $R/run/ng && mount -t erofs -o ro "$NG" $R/run/ng; } || CLIENT=classic ;;
  bp) grep -q " $R/run/bp " /proc/mounts || { mkdir -p $R/run/bp && mount -t erofs -o ro "$BP" $R/run/bp; } || CLIENT=classic ;;
esac
JOIN=""; case "$SERVER" in "") ;; *:*) JOIN="-join -port ${SERVER##*:} ${SERVER%:*}" ;; *) JOIN="-join $SERVER" ;; esac
case "$CLIENT" in
  ng) BIN="/lib/ld-linux-aarch64.so.1 --library-path /run/ng/lib /run/ng/bin/xpilot-ng-x11" ;;   # (no env(1) in the image)
  bp) BIN="/lib/ld-linux-aarch64.so.1 --library-path /run/bp/lib /run/bp/bin/bloodspilot-client-x11" ;;
  *)  BIN=/opt/xpilot/bin/xpilot ;;
esac
rm -f /xp-exit /xp-client.pid
# one session; SIGTERM to the pid makes the client send its quit packet (Leave)
setsid sh -c "HOME=/home/pilot DISPLAY=:0 chroot $R $BIN -name '$NAME' -user '$NAME' -geometry 1024x768+0+0 $JOIN & echo \$! > /xp-client.pid; wait \$!; echo \$? > /xp-exit" </dev/null >/xp-client.log 2>&1 &
echo "xpilot ($CLIENT) started on $DEV"
