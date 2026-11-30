# Extra XPilot clients for play.xpilot.org, cross-built for the aarch64 guest (Debian 13 "trixie",
# the same release as the base guest image) and packed as one small EROFS disk each:
#   xpilot-ng.erofs    XPilot NG 4.7.3 X11 client      (github.com/xpilot-org/xpilot-ng, GPL-2.0)
#   bloodspilot.erofs  BloodsPilot X11 client 1.4.0     (github.com/xpilot-org/bloodspilot-clients, GPL-2.0)
# Each disk holds bin/<client>, its data, and the shared libraries it needs (lib/, via LD_LIBRARY_PATH). The guest
# mounts them at /run/ng and /run/bp (start.sh; /run is a tmpfs there), which is also the compiled-in prefix.
#   docker build -f phase2/clients/Dockerfile --output type=local,dest=phase2/clients/out phase2/clients
FROM debian:trixie AS build
ARG NG_REF=058b50d2caca4a1e38a85f7b998b0a0778d322b0
ARG BP_REF=fec07b08279b853c14bbba7f6ba2a859dd096f8a
RUN dpkg --add-architecture arm64 && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates git build-essential gcc-aarch64-linux-gnu cmake autoconf automake pkg-config file erofs-utils \
      libx11-dev:arm64 libxext-dev:arm64 zlib1g-dev:arm64 libexpat1-dev:arm64 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone https://github.com/xpilot-org/xpilot-ng.git ng && git -C ng checkout -q $NG_REF \
 && git clone https://github.com/xpilot-org/bloodspilot-clients.git bp && git -C bp checkout -q $BP_REF
COPY build.sh /build.sh
RUN sh /build.sh
FROM scratch
COPY --from=build /out/ /
