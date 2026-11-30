#!/bin/sh
# Runs in the cross-build container (see Dockerfile). Produces /out/{xpilot-ng,bloodspilot}.erofs.
set -eux
T=aarch64-linux-gnu; L=/usr/lib/$T
# copy the non-glibc shared libraries a binary needs (recursively) into $2/lib; glibc comes from the base guest
libs() {
  todo="$1"; seen=""
  while [ -n "$todo" ]; do
    f=${todo%% *}; [ "$todo" = "$f" ] && todo="" || todo=${todo#* }
    for n in $($T-readelf -d "$f" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p'); do
      case "$n" in libc.so*|libm.so*|ld-linux*|libdl.so*|libpthread.so*|librt.so*) continue;; esac
      case " $seen " in *" $n "*) continue;; esac; seen="$seen $n"
      p=$(readlink -f $L/$n); cp "$p" "$2/lib/$n"; todo="$todo $p"
    done
  done
}
# XPilot NG 4.7.3, X11 client only
cd /src/ng
cp /usr/share/misc/config.sub /usr/share/misc/config.guess config/   # 2010 config.sub predates aarch64
./configure --host=$T --prefix=/run/ng --disable-sdl-client --disable-sound --disable-replay --disable-xp-mapedit \
  --x-includes=/usr/include --x-libraries=$L >/dev/null
make -j"$(nproc)" -C lib >/dev/null; make -j"$(nproc)" -C src/common >/dev/null; make -j"$(nproc)" -C src/client >/dev/null
mkdir -p /root/ng/bin /root/ng/lib /root/ng/share
cp src/client/x11/xpilot-ng-x11 /root/ng/bin/; $T-strip /root/ng/bin/xpilot-ng-x11
make -C lib install DESTDIR=/tmp/ngi >/dev/null; cp -r /tmp/ngi/run/ng/share/* /root/ng/share/
cp COPYING /root/ng/COPYING; echo "XPilot NG 4.7.3, github.com/xpilot-org/xpilot-ng @ $(git rev-parse HEAD)" > /root/ng/SOURCE
libs /root/ng/bin/xpilot-ng-x11 /root/ng
# BloodsPilot X11 client
cd /src/bp
cmake -S . -B b -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 -DCMAKE_C_COMPILER=$T-gcc \
  -DCMAKE_LIBRARY_ARCHITECTURE=$T -DCMAKE_INSTALL_PREFIX=/run/bp -DCMAKE_BUILD_TYPE=Release \
  -DBLOODSPILOT_BUILD_454_CLIENT=OFF -DBLOODSPILOT_BUILD_X11_CLIENT=ON -DBLOODSPILOT_BUILD_REPLAY=OFF >/dev/null
cmake --build b -j"$(nproc)" >/dev/null
DESTDIR=/tmp/bpi cmake --install b >/dev/null
mkdir -p /root/bp/lib; cp -r /tmp/bpi/run/bp/* /root/bp/
$T-strip /root/bp/bin/*; cp COPYING /root/bp/COPYING; echo "BloodsPilot clients, github.com/xpilot-org/bloodspilot-clients @ $(git rev-parse HEAD)" > /root/bp/SOURCE
libs "$(ls /root/bp/bin/* | head -1)" /root/bp
mkdir -p /out
for c in ng bp; do find /root/$c -type f | sed "s|/root/$c/||" | sort > /out/$c.files; done
mkfs.erofs -zzstd,level=19 -Efragments,dedupe -C262144 -Lxpng -T0 --all-root /out/xpilot-ng.erofs /root/ng >/dev/null
mkfs.erofs -zzstd,level=19 -Efragments,dedupe -C262144 -Lxpbp -T0 --all-root /out/bloodspilot.erofs /root/bp >/dev/null
ls -l /out; file /root/ng/bin/* /root/bp/bin/*; ls /root/ng/lib /root/bp/lib
