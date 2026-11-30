# Cross-build the classic XPilot 4.5.5 X11 client for aarch64 (unkernel's guest ISA) against Debian 13 libs.
FROM debian:trixie-slim
RUN dpkg --add-architecture arm64 && apt-get update && apt-get install -y --no-install-recommends \
      build-essential crossbuild-essential-arm64 xutils-dev bzip2 file \
      libx11-dev:arm64 libxext-dev:arm64 zlib1g-dev:arm64 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# xpsrc = ../../src:  docker build --build-context xpsrc=../../src -t xpilot-arm64-cross .
COPY --from=xpsrc xpilot-4.5.5.tar.bz2 patch-modern.sh ./
RUN tar xjf xpilot-4.5.5.tar.bz2 && cd xpilot-4.5.5 && sh ../patch-modern.sh \
 && xmkmf -a >/tmp/xmkmf.log 2>&1 \
 && find . -name Makefile | xargs sed -i 's/-D__amd64__//g' \
 && (make -j"$(nproc)" CC=aarch64-linux-gnu-gcc AR="aarch64-linux-gnu-ar cq" RANLIB=aarch64-linux-gnu-ranlib >/tmp/make.log 2>&1 || (grep -E "error" /tmp/make.log | head -30; false))
RUN cd xpilot-4.5.5 && file src/client/xpilot src/server/xpilots && mkdir -p /out/bin \
 && cp src/client/xpilot src/server/xpilots /out/bin/ && aarch64-linux-gnu-strip /out/bin/* \
 && cp -r lib /out/lib
