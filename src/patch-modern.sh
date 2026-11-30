#!/bin/sh
# Minimal fixes so classic XPilot 4.5.5 builds with modern gcc/glibc. Run from source top dir.
set -e
sed -i 's/\bgetline(/xp_getline(/g' src/client/textinterface.c
sed -i 's|^CDEBUGFLAGS = -O.*|CDEBUGFLAGS = -O2 -fcommon -std=gnu89 -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-cpp|' Local.config
sed -i 's|^PREFIX = /usr/local|PREFIX = /opt/xpilot|' Local.config
# Welcome screen "Internet" button: 4.5.5 never resolves meta.xpilot.org (the DNS-lookup branch
# is dead code: fd is never -2) and falls back to a hard-coded, long-dead IP 64.235.48.198.
# Always resolve the names, and use today's meta IP as the fallback.
sed -i 's/^#define META_IP\(_TWO\)\?\t\+"64.235.48.198"/#define META_IP\1\t\t"45.55.104.252"/' src/client/welcome.c
sed -i 's/\tif (metas\[i\].sock.fd == -2) {/\tif (1) {  \/* always resolve (was dead code) *\//' src/client/welcome.c
grep -q '45.55.104.252' src/client/welcome.c && grep -q 'always resolve' src/client/welcome.c
