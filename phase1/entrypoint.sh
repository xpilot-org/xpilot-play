#!/bin/bash
# One player session: Xvfb -> xpilot client -> x11vnc (localhost) -> websockify/noVNC on :6080
set -e
Xvfb :0 -screen 0 "$SCREEN" -nolisten tcp -ac +extension XTEST >/tmp/xvfb.log 2>&1 &
for i in $(seq 50); do [ -e /tmp/.X11-unix/X0 ] && break; sleep 0.1; done
xset r off 2>/dev/null || true          # no X autorepeat: XPilot tracks press/release itself
# x11vnc: -norepeat keeps autorepeat off while clients connected; -nodragging/-noxdamage for speed
# (no -threads: with it x11vnc busy-loops and stops accepting on a 1-vCPU host)
x11vnc -display :0 -localhost -forever -shared -nopw -norepeat -noxdamage \
       -defer 10 -wait 10 -rfbport 5900 -quiet >/tmp/x11vnc.log 2>&1 &
# client in a loop so a quit/kick returns to the game; if the nick is taken (e.g. a ghost of a
# previous session still timing out on the server) retry as name2, name3, ...
( name="$XPILOT_NAME"; n=1
  while true; do
    : > /tmp/xpilot.last
    /opt/xpilot/bin/xpilot -name "$name" -geometry "${GEOMETRY:-1024x768+0+0}" $XPILOT_ARGS >/tmp/xpilot.last 2>&1 || true
    cat /tmp/xpilot.last >> /tmp/xpilot.log
    if grep -q "nick is already used" /tmp/xpilot.last; then n=$((n+1)); name="$(echo "$XPILOT_NAME" | cut -c1-12)$n"; fi
    sleep 1
  done ) &
# only expose the websocket once x11vnc accepts connections (broker waits on :6080)
for i in $(seq 100); do (echo > /dev/tcp/127.0.0.1/5900) 2>/dev/null && break; sleep 0.1; done
exec websockify --web /usr/share/novnc 6080 localhost:5900
