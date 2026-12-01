# xpilot-play: classic XPilot 4.5.5 in the browser

Play the XPilot X11 clients (classic 4.5.5, plus XPilot NG and BloodsPilot) from a web page, built from source
(with the xpilot-org build patches) for Linux-in-wasm, against the servers on the meta list. Two ways, both working end to end (tested 2026-11-29):

| | Phase 1: stream the X11 client | Phase 2: run the client in the browser (unkernel) |
|---|---|---|
| How | Per-player container: Xvfb → `xpilot` → x11vnc → websockify/noVNC | Linux 7.x kernel compiled to wasm (unkernel), Debian guest, Xorg fbdev+evdev, aarch64 `xpilot` |
| Game traffic | UDP from the container (server side) | UDP from inside the browser over a **Wisp** WebSocket gateway (Wisp v2 has UDP streams; unkernel 0.3 `wispBackend` uses them) |
| Status | Works, incl. session broker (one container per player) | **Works** in headless Chrome: boots, joins server over UDP, keyboard + mouse, meta list |
| Key→pixel (box-local) | 19–40 ms (median ≈ 29) + WAN RTT | 6–38 ms (median ≈ 17); game input still goes client→server over WAN |
| Server cost / player | ≈ 25–36 % of a vCPU, 55–80 MiB RAM, 0.03–0.9 Mbit/s | ≈ nothing: Wisp relay ~1.5–3 KiB/s per player |
| Client cost | any browser | JSPI browser (Chrome/Edge 137+, Firefox 153+, Safari 27+); ~50 % of a core; **first load 13.1 MiB over the wire** (22 MiB raw), ready ≈ 1.6 s after the files arrive |

## Layout
- `src/` – upstream `xpilot-4.5.5.tar.bz2` (sha256 5e40424d…cd92a) and `patch-modern.sh` (modern gcc fixes +
  **welcome-screen meta fix**); both Docker builds take them as the `xpsrc` build context.
- `phase1/` – streamed client
  - `Dockerfile` (targets `server`, `web`), `entrypoint.sh`, `xpilotrc`, `web/play.html` (noVNC page: scaling, focus,
    fullscreen + Keyboard Lock, auto-reconnect)
  - `broker/broker.mjs` – zero-dep Node broker: `/new?name=X` starts a session container via the Docker socket and
    proxies `/s/<id>/…` (HTTP + WebSocket); idle reaper, seat cap, cap-drop, mem/cpu limits, `BASE_PATH` for a prefix
  - `compose.yaml` – local test server (robots) + broker on :8080 (+ `--profile static` players on :16081/:16082)
  - `test/cdp.mjs`, `test/welcome.mjs` – headless-Chrome tests (screenshots, keys, latency, bandwidth)
- `phase2/` – client in the browser (unkernel), versions pinned in `package.json`
  (`unkernel` 0.3.0-261129-61519ce, `@mercuryworkshop/wisp-js` 0.5.4)
  - `arm64/` – cross-build of client/server for aarch64 (unkernel's guest ISA)
  - `proto/` – Debian guest provisioning (`provision.mjs`, `run-xpilot.mjs`), strace file trace, Node prototype
  - `image/` – the slim guest image: `collect.sh` (Xorg fbdev/evdev, xkbcomp, xset, dash, xkb, ISO8859-1 fonts,
    `xpilot` + their ldd closure), `packages.sh` (Debian package list + copyright files), `build-image.sh`
    (→ `out/xpilot-root.erofs`, zstd EROFS ≈ 7.7 MiB), `node-test.mjs`
  - `web/` – `index.html` (boots unkernel's base system, mounts the image lazily over HTTP Range, canvas + evdev
    input, Wisp networking) and `start.sh` (mounts the image, chroots Xorg + xpilot)
  - `gateway/` – `server.mjs` (static files with Range + COOP/COEP, Wisp gateway at `/wisp/`, Origin check, per-IP cap)
    and `allowlist.mjs` (TCP only to the meta server; UDP only to hosts the meta server lists)
  - `web/lobby.mjs` – pure helpers of the server list (meta2 `+wt`/`+ws` transport matching, ⓘ JSON card, popover placement)
  - `test/browser.mjs` (end-to-end in headless Chrome), `test/welcome.mjs`, `test/allowlist.test.mjs`, `test/lobby.test.mjs` (offline), `test/lobby-ui.mjs <url>` (lobby UI in headless Chrome)
- `deploy/` – production compose for the droplet (Caddy TLS for play/wisp.xpilot.org, broker with 2 seats, gateway),
  `Caddyfile`, `stage-site.sh`, `.env.example`, `compose.local.yaml` (local smoke test); see `deploy/README.md`.
- `ci/check.yml` – GitHub Actions workflow, to be moved to `.github/workflows/` (needs a token with `workflow` scope).
- `THIRD-PARTY.md` – licences of what is built on or shipped (unkernel, wisp-js, Debian packages, noVNC, …).

## Run it locally
```sh
# phase 1
cd phase1 && docker compose build && docker compose --profile build build web-image && docker compose up -d
open http://localhost:8080/                           # name -> own session; or /new?name=Bjorn
# phase 2 (build the guest image first, see deploy/README.md step 3)
cd phase2 && npm ci && STATIC_HOSTS=<server-ip> ALLOW_PRIVATE=1 npm run gateway
open "http://localhost:8090/?server=<server-ip>&name=Bjorn"   # no ?server= -> welcome screen with the meta list
node test/browser.mjs "http://localhost:8090/?server=<server-ip>&name=Test" test/shots-local
```
Box quirks (not needed on a normal host): `sysctl net.bridge.bridge-nf-call-iptables=0` (otherwise UDP between
containers on a user-defined bridge is dropped there), and its synthetic DNS means meta.xpilot.org must be pinned
(`--add-host` / `DNS_OVERRIDE=meta.xpilot.org=45.55.104.252`).

## Bug found in 4.5.5 (fixed in patch-modern.sh)
The welcome screen's **Internet** button never resolves `meta.xpilot.org` (the lookup branch is dead code: it checks
`fd == -2`, which is never set) and connects to a hard-coded dead IP `64.235.48.198`, so it hangs on
"Establishing connections with 2 metaservers…". Patch: always resolve, fallback IP 45.55.104.252. With it the list loads.

## Key mapping / input notes
- Defaults: A/S turn, Shift thrust, Enter fire, Space shield, Tab mine, `\` missile, F (and Ctrl) refuel, M talk, Esc swap settings.
- Browser-owned keys: Ctrl+W/T/N, Ctrl+Tab, F11, Esc (fullscreen). Shipped `.xpilotrc` drops Ctrl from refuel; Tab/Space/
  Backspace/arrows are preventDefault'ed; "Fullscreen + key lock" uses the Keyboard Lock API (Chromium only) so even
  Ctrl+W/Esc reach the game. Firefox/Safari: avoid Ctrl/Esc bindings.
- Autorepeat: XPilot tracks press/release itself. Phase 1 turns X autorepeat off (`xset r off`, x11vnc `-norepeat`);
  phase 2 drops browser repeats and the guest evdev device has no EV_REP. Blur releases all held keys (phase 2).
- Mouse: phase 2 maps the canvas to the guest's absolute tablet (event2) for menus/welcome screen.

## Latency
Box-local key→pixel (talk window opening): phase 1 19–40 ms (noVNC → websockify → x11vnc `-defer 10 -wait 10` → X → back),
phase 2 6–38 ms. In real play add: phase 1 = one WAN RTT browser↔streamer (+ streamer↔game server, ~0 if co-located);
phase 2 = WAN RTT browser↔gateway↔server for game packets only (screen is local). XPilot itself ticks at 12–14 fps
(70–80 ms/frame), which dominates either way. Tuning left: x11vnc `-defer 0 -wait 5` (not `-threads`: it busy-loops on a 1-vCPU host), 16-bit depth, Xpra instead of VNC.

## Resource estimates (phase 1, per concurrent player)
Measured: idle session 0.5 % CPU / 53 MiB; streamed & flying 25–36 % of one box vCPU (Xvfb ~5 %, x11vnc ~8 %, websockify,
xpilot) / 72–80 MiB. Bandwidth 4–110 KiB/s (≈0.03–0.9 Mbit/s) depending on scrolling; ≈ 0.2–0.4 GB/hour.
Test server (robots) 0.5 % CPU, 4 MiB. Broker 21 MiB.
- 1 vCPU / 1 GB ($6): 2–3 players · 2 vCPU / 2–4 GB ($18–24): 5–6 · 4 vCPU / 8 GB ($48): 10–12.
Phase 2 moves that cost to the player's browser; the server side is one Wisp gateway (tiny).

## Phase 2 details
- unkernel (github.com/pithings/unkernel): Linux 7.x compiled to wasm, GPL-2.0 kernel + MIT SDK, needs JSPI. Very
  young (daily 0.x releases), so the exact version is pinned in `phase2/package.json` / `package-lock.json`.
- Guest: unkernel's built-in busybox base system boots from `unkernel.wasm` alone; `start.sh` mounts
  `xpilot-root.erofs` (disk read lazily with HTTP Range) read-only and chroots Xorg (`fbdev` on `/dev/fb0`, `evdev`
  keyboard `event0`, tablet `event2`) and the xpilot client into it. The page blits `vm.frame()` to a canvas.
- Download: `unkernel.wasm` 12.9 MiB (4.9 MiB gzip, precompressed), `xpilot-root.erofs` 7.7 MiB (already zstd),
  JS 0.5 MiB gzip → **13.1 MiB transferred** (was 158 MiB with the Debian distro + data disk).
- Net: `wispBackend` carries the guest's TCP (meta list, 4401) and UDP (game) as Wisp v2 streams to our gateway,
  which opens the real sockets. The gateway only allows TCP to the meta server(s) on 4400–4402 and UDP (ports ≥ 1024) to
  hosts the meta server currently lists (refreshed every minute, entries kept for two refreshes) — host-based, not
  port-based, because servers hand each client an ephemeral UDP port after the 15345 contact. The check runs
  synchronously when a stream is created, so nothing is sent to a denied destination. Plus Origin check, 4
  connections per IP, 16 streams per connection.
- Robustness: no uncaught page errors (the old stray PtyError came from a background `exec`; the client is now fully
  detached with `setsid … </dev/null` and the page has rejection handlers).
- Known nits: the player shows as "name (root)" (the guest runs xpilot as root inside the chroot); no sound yet;
  a transient `Failed to fetch` for one Range read was seen once right after a Caddy restart (the read is retried).

## Alternative: native Emscripten/WASM port (for comparison)
Client = 34k lines C, Xlib used in 23 files (114 distinct calls, ~600 call sites: drawing, fonts, pixmaps, widgets,
welcome screen). Port = replace Xlib with SDL2/canvas (or an Xlib shim), and still replace UDP (Emscripten has no UDP)
with a WebSocket/WebTransport transport to the same kind of gateway. Estimate 4–8 weeks for a faithful client,
much smaller download (~1–2 MB) and lower CPU; but it's a fork to maintain. (xpilot-ng has an SDL/OpenGL client
that could be a head start, at the cost of NG protocol/feature differences.) unkernel gets the existing classic
client running now, without a port; the port is the long-term polish option.

## Recommended path
1. Phase 2 is the default "Play" for JSPI browsers (slim image and gateway allowlist are done).
2. Phase 1 at `/stream/` as the fallback for older browsers/phones, with a small seat cap.
3. Consider the native port only if phase 2's download/CPU proves to be a problem.

## Deploying
See `deploy/README.md`: Caddy (TLS for `play.xpilot.org` + `wisp.xpilot.org`), the phase-2 gateway, and the phase-1
broker capped at 2 seats on the current 1 vCPU / 1 GB droplet next to the meta and game servers.
**Live:** https://play.xpilot.org (in the browser). The streamed phase-1 fallback was retired on 2026-11-30 (code kept in `phase1/`, see deploy/README.md).

## Licence
GPL-2.0-only, like XPilot ([LICENSE](LICENSE)); third-party notices in [THIRD-PARTY.md](THIRD-PARTY.md).
