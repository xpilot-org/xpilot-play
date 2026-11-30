# Classic XPilot 4.5.5 -> browser via Xvfb + x11vnc + noVNC/websockify.
# Targets:  server  (xpilots test server)   |   web (X11 client streamed to browser)
FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential xutils-dev libx11-dev libxext-dev zlib1g-dev bzip2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# xpsrc = ../src (compose additional_contexts / docker build --build-context xpsrc=../src)
COPY --from=xpsrc xpilot-4.5.5.tar.bz2 patch-modern.sh ./
RUN tar xjf xpilot-4.5.5.tar.bz2 && cd xpilot-4.5.5 && sh ../patch-modern.sh \
 && xmkmf -a >/tmp/xmkmf.log 2>&1 && make -j"$(nproc)" >/tmp/make.log 2>&1 \
 && make install >/tmp/install.log 2>&1 && strip /opt/xpilot/bin/*

FROM debian:bookworm-slim AS server
RUN apt-get update && apt-get install -y --no-install-recommends zlib1g && rm -rf /var/lib/apt/lists/* \
 && useradd -r -m xpilot
COPY --from=build /opt/xpilot /opt/xpilot
USER xpilot
EXPOSE 15345/tcp 15345/udp
# -noquit: keep running with 0 players; drop "+reportToMetaServer" in prod to list on meta
ENTRYPOINT ["/opt/xpilot/bin/xpilots", "-noquit", "+reportToMetaServer"]

FROM debian:bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb x11vnc novnc websockify libx11-6 libxext6 zlib1g x11-xserver-utils xfonts-base xfonts-75dpi xfonts-100dpi \
      procps tini \
    && rm -rf /var/lib/apt/lists/* && useradd -m pilot
COPY --from=build /opt/xpilot /opt/xpilot
COPY web/ /usr/share/novnc/
COPY entrypoint.sh /entrypoint.sh
COPY --chown=pilot xpilotrc /home/pilot/.xpilotrc
ENV DISPLAY=:0 SCREEN=1024x768x24 XPILOT_ARGS="" XPILOT_NAME=pilot
USER pilot
EXPOSE 6080
# tini -g: SIGTERM reaches the whole group, so xpilot sends a clean quit to the server
ENTRYPOINT ["/usr/bin/tini","-g","--","/entrypoint.sh"]
