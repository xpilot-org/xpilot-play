# Extra XPilot clients for play.xpilot.org, cross-built for the aarch64 guest (Debian 13 "trixie",
# the same release as the base guest image) and packed as one small EROFS disk each:
#   xpilot-ng.erofs    XPilot NG 4.7.3 X11 client      (github.com/ksoderbl/xpilot-ng, GPL-2.0)
#   bloodspilot.erofs  BloodsPilot X11 client 1.4.0     (github.com/ksoderbl/bloodspilot-clients, GPL-2.0)
# Each disk holds bin/<client>, its data, and the shared libraries it needs (lib/, via LD_LIBRARY_PATH). The guest
# mounts them at /run/ng and /run/bp (start.sh; /run is a tmpfs there), which is also the compiled-in prefix.
#   docker build -f phase2/clients/Dockerfile --output type=local,dest=phase2/clients/out phase2/clients
FROM debian:trixie AS build
ARG NG_URL=https://github.com/ksoderbl/xpilot-ng.git
ARG NG_REF=058b50d2caca4a1e38a85f7b998b0a0778d322b0
ARG BP_URL=https://github.com/ksoderbl/bloodspilot-clients.git
ARG BP_REF=fec07b08279b853c14bbba7f6ba2a859dd096f8a
RUN dpkg --add-architecture arm64 && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates git build-essential gcc-aarch64-linux-gnu cmake autoconf automake pkg-config file erofs-utils \
      libx11-dev:arm64 libxext-dev:arm64 zlib1g-dev:arm64 libexpat1-dev:arm64 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# Clone each upstream and refuse to proceed unless HEAD is exactly the pinned commit.
RUN git clone "$NG_URL" ng && git -C ng checkout -q "$NG_REF" && test "$(git -C ng rev-parse HEAD)" = "$NG_REF" \
 && git clone "$BP_URL" bp && git -C bp checkout -q "$BP_REF" && test "$(git -C bp rev-parse HEAD)" = "$BP_REF"
COPY build.sh /build.sh
RUN sh /build.sh
FROM scratch
COPY --from=build /out/ /
