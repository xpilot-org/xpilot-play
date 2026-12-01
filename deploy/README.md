# Deploying xpilot-play (droplet)

**Status: live since 2026-11-30** at https://play.xpilot.org (phase 2). The streamed phase-1 version (`/stream/`) was retired the same day: Caddy redirects it to `/`, and the `broker` service is behind the compose profile `stream` (re-enable: restore the Caddy `handle_path /stream/*` block and `docker compose --profile stream up -d broker`; the image `xpilot-play-seat:4.5.5` is kept). Previously also https://play.xpilot.org/stream/
(phase 1, 2 seats) and wss://wisp.xpilot.org/wisp/ (gateway), on the xpilot.org droplet in
`/opt/xpilot/play` (compose project `xpilot-play`; `.env` sets `GATEWAY_TAG`, `DNS_OVERRIDE` and
`EXTRA_HOSTS` so meta.xpilot.org resolves to the droplet's own address).

**Local game server on the same host:** the classic `xpilots` runs with host networking, so it answers
containers from the Docker bridge address and they never see the reply. the infra repo's
`host/xpilot-play-nat.service` adds `iptables -t nat PREROUTING -s 172.16.0.0/12 -d <public IP> -p udp
--dports 15345,15400:15415 -j REDIRECT`, which makes conntrack rewrite the reply source.

**Rollback:** `cd /opt/xpilot/play/deploy && docker compose down` (the meta and game server are not
part of this project); DNS records and the NAT unit live in the (private) infrastructure repo.

## What runs
| Service | Role | Limits |
|---|---|---|
| `caddy` | TLS (automatic ACME) for `play.xpilot.org` and `wisp.xpilot.org`; serves the phase-2 site (`site/`, HTTP Range, COOP/COEP, precompressed wasm) and proxies `/stream/` to the broker | 96 MiB |
| `gateway` | phase-2 Wisp gateway: TCP only to the meta server (4400-4402), UDP only to hosts the meta server lists that answer a 4.5.5 contact probe (list refreshed every 20 s, probes every 60 s), Origin = `https://play.xpilot.org`, 4 connections per IP, 16 streams per connection | 128 MiB, 0.5 CPU |
| `broker` | phase-1 seats: one `xpilot-play-seat` container per player (Xvfb + x11vnc + noVNC), `MAX_SESSIONS=2`, 90 s idle reaper | 64 MiB (+ 256 MiB / 1 CPU cap per seat) |

The existing meta server (4400-4402) and classic game server (15345 + its UDP ports) are untouched;
the stack only binds 80/443.

`https://play.xpilot.org/` = phase 2 (Linux-in-wasm client, JSPI browsers: Chrome/Edge 137+,
Firefox 153+, Safari 27+). `https://play.xpilot.org/stream/` = phase 1 fallback for any browser.

## Steps (when the DNS/droplet work is finished)
1. DNS: `play` and `wisp` A records → droplet IP. With Cloudflare, either DNS-only (grey cloud), or
   proxied with SSL mode "Full (strict)" (WebSockets are fine through the proxy).
2. Firewall: allow 80/tcp, 443/tcp, 443/udp (HTTP/3) in addition to what the meta/game servers use.
3. On a build machine (needs Docker + Node 24; the guest image step boots Debian in unkernel):
   ```sh
   (cd phase2/arm64 && docker build --build-context xpsrc=../../src -t xpilot-arm64-cross . \
      && id=$(docker create xpilot-arm64-cross) && docker cp $id:/out/. out/ && docker rm $id)
   (cd phase2 && npm ci && node proto/provision.mjs && node proto/run-xpilot.mjs && npm run image)
   deploy/stage-site.sh                  # -> deploy/site/ (≈ 30 MB incl. .gz copies)
   ```
   Or reuse a published `xpilot-root.erofs`: `IMAGE=/path/xpilot-root.erofs deploy/stage-site.sh`.
4. Copy the repo (with `deploy/site/`) to the droplet, then there:
   ```sh
   cd deploy && cp .env.example .env
   docker compose -f compose.build.yaml build          # phase-1 seat image (compiles XPilot, ~3 min)
   docker compose up -d --build
   ```
   On a 1 GB droplet build images elsewhere and `docker save | ssh droplet docker load` if memory is tight.
5. Check: `curl -I https://play.xpilot.org/` (COOP/COEP headers), `https://play.xpilot.org/stream/healthz`,
   `docker compose logs gateway` shows `[allowlist] N servers from meta.xpilot.org:4401`.

If the droplet's own game server should be reachable while it is not on the meta list, set
`STATIC_HOSTS=<its public IP>` in `.env`. Classic servers hand clients an ephemeral UDP port; if the
droplet firewall filters UDP, start the server with `-clientPortStart 15346 -clientPortEnd 15400` and
open that range.

## Local smoke test (done on the box, plain HTTP)
```sh
PLAY_HOST=http://localhost:18080 WISP_HOST=http://localhost:18081 \
  docker compose -f compose.yaml -f compose.local.yaml up -d --build
WISP_HOST=localhost:18081 ./stage-site.sh && sed -i 's|wss://localhost|ws://localhost|' site/index.html && rm site/index.html.gz
```
Result: phase-2 page loaded through Caddy (13.1 MiB transferred, ready in 1.6 s), joined a local
server via the gateway, key→pixel 6–38 ms; phase-1 seats start via `/stream/new`, the third is
refused (503) with `MAX_SESSIONS=2`, and the noVNC WebSocket goes through Caddy.

## Capacity on the current droplet (1 vCPU / 1 GB, with meta + game server)
Memory (steady): OS + sshd ≈ 200 MB, Docker ≈ 70 MB, Caddy ≈ 30 MB, gateway ≈ 50 MB, broker ≈ 20 MB,
meta + game server < 20 MB → ≈ 400 MB used, ≈ 550 MB left. A streamed phase-1 seat is 72–80 MiB and
**25–36 % of a vCPU** while flying. CPU is the limit: 2 seats ≈ 50–70 % of the CPU, leaving room for
the game server (robots ≈ 1–5 %), Caddy/TLS and the gateway. **Phase-1 seats: 2** (3 at most, with
visible lag when all fly). Phase-2 players cost the droplet almost nothing (≈ 1.5–3 KiB/s of relayed
UDP each, negligible CPU), so they are limited by bandwidth and the game server, not by seats.
