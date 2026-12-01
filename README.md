# xpilot-play

> Part of [XPilot Web](https://github.com/xpilot-org/xpilot-web), bringing XPilot to the web era. See that repo for the architecture, protocols, and roadmap.

**Live: [play.xpilot.org](https://play.xpilot.org)** — the XPilot web lobby: pick a server from the live list, or type any `host[:port]`, and play in your browser tab.

`xpilot-play` is the web portal behind play.xpilot.org: the live lobby, one-click Join, Direct Connect, and the planned home of pilot accounts, the ship editor, and the map editor. It ties together the native browser client and a fallback that runs the original Linux clients inside the browser. The old and new architecture are explained at [www.xpilot.org/modern/](https://www.xpilot.org/modern/).

| Repo | Role |
|---|---|
| [xpilot-web](https://github.com/xpilot-org/xpilot-web) | Umbrella for bringing XPilot to the web era: protocol specs, the `xpilot-edge` WebTransport/WebSocket sidecar for unmodified servers, reference server patches, and the roadmap |
| **xpilot-play** (this repo) | The play.xpilot.org web portal and lobby |
| [xpilot-js](https://github.com/xpilot-org/xpilot-js) | **XPilot JS**: native TypeScript/Canvas client, the default *Join* (served at `play.xpilot.org/join`) |
| [xpilot-meta](https://github.com/xpilot-org/xpilot-meta) | Open-source HTTPS meta server (`meta2.xpilot.org`) |
| [xpilot-classic](https://github.com/xpilot-org/xpilot-classic) | Classic XPilot 4.5.5 source |
| [xpilot.org](https://github.com/xpilot-org/xpilot.org) | The www.xpilot.org website |

## What play.xpilot.org does

- **Live server lobby.** The list comes from the classic meta server (UDP/TCP via the gateway); the HTTPS meta at [`meta2.xpilot.org/v1/servers.json`](https://meta2.xpilot.org/v1/servers.json) adds per-server transports (`+wt` / `+ws` tags) and the ⓘ JSON card. Unreachable servers are collapsed; the list degrades gracefully if meta2 is down.
- **XPilot JS is the default *Join*** for Classic 4.x, NG 4.7 and TNG 5.x servers. It runs as TypeScript/Canvas2D at 60 fps with no VM and loads instantly. Source: [xpilot-js](https://github.com/xpilot-org/xpilot-js).
- **Servers it talks to:** Classic 4.5.5, XPilot NG, TNG, [XPilot Infinity](https://github.com/kekyo/xpilot-infinity) (NG family; WebSocket `wss://host:15347/xpilot`), and BloodsPilot-compatible servers.
- **Direct Connect.** Type `host[:port]` (default 15345) or paste an `xpilot-edge` / Infinity URL to join an unlisted server straight from the browser (`/join?direct=1`).
- **Transports.** WebTransport (QUIC) and WebSocket straight to the server via [xpilot-edge](https://github.com/xpilot-org/xpilot-web/tree/main/sidecar) (or Infinity's built-in WebSocket); a **UDP relay** (Wisp over WSS at `wisp.xpilot.org`, allowlisted to meta-listed hosts) for servers that have no browser transport.
- **Linux/WASM fallback (unkernel).** For anything XPilot JS doesn't cover, the *Join* menu offers the original clients (Classic 4.5.5, NG, BloodsPilot) built from source and run inside a Linux kernel compiled to WebAssembly ([unkernel](https://github.com/pithings/unkernel)), with game UDP carried over the Wisp relay. Needs a JSPI browser (Chrome/Edge 137+, Firefox 153+, Safari 27+).
- **Shared preferences.** Pilot name and prefs are shared with XPilot JS through a `.xpilot.org` cookie.

### Examples

XPilot JS (`/join`) takes these query parameters. `port` is the game server's UDP contact port (default 15345), except for Infinity, where it is the WebSocket port (default 15347). `edge` is `host:port`, not a URL (default `host:4433`). There is no `?ws=` parameter.

**1. Public server running [xpilot-edge](https://github.com/xpilot-org/xpilot-web/tree/main/sidecar)** — game1's TNG server ("The Globe"). The host is on the meta list, so XPilot JS uses the WebTransport URL and certificate hash advertised by `meta2` (typically `https://game1.xpilot.org:4433`) rather than probing `/info`:

```
https://play.xpilot.org/join?host=game1.xpilot.org&port=15346
```

**2. Self-hosted or LAN xpilot-edge** with a self-signed certificate. `&direct=1` keeps the public UDP relay out of the path. `&hash=` is the SHA-256 of the edge certificate (64 hex digits, optional colons, or base64 — the value is also in the edge's `/info` JSON as `certHashSha256`). With a hash, `/info` is not fetched (needed when the cert is not publicly trusted):

```
https://play.xpilot.org/join?host=192.168.1.10&port=15345&direct=1&edge=192.168.1.10:4433&hash=<sha256-hex>
```

If the edge certificate *is* publicly trusted, you can omit `&hash=`; the client then auto-probes `https://192.168.1.10:4433/info`. If the edge is on the same host at port 4433, `&edge=` can be omitted too.

**3. [XPilot Infinity](https://github.com/kekyo/xpilot-infinity)'s built-in WebSocket** (`wss://host:15347/xpilot`). Use `proto=infinity` and `scheme=wss` (or `ws`); `port` is the WebSocket port, and `direct=1` is implied:

```
https://play.xpilot.org/join?host=example.com&port=15347&direct=1&proto=infinity&scheme=wss
```

or paste the endpoint as `host`:

```
https://play.xpilot.org/join?host=wss://example.com:15347/xpilot
```

The lobby's Direct connect box accepts the same `host:port` or `wss://…/xpilot` paste and builds these URLs for you.

**4. Unpatched legacy server** that is on the public meta list and has no `+wt`/`+ws` transport. XPilot JS falls back automatically to the Wisp UDP-Relay at `wisp.xpilot.org` (allowlisted to meta-listed hosts only — unlisted servers cannot use the relay):

```
https://play.xpilot.org/join?host=<meta-listed-host>&port=15345
```

## Architecture in one picture

```
 browser tab ── lobby (this repo: phase2/web) ── meta2 HTTPS list + classic meta list
     │
     ├─ XPilot JS (xpilot-js) ──WebTransport / WSS──► xpilot-edge ──UDP──► xpilots (Classic / NG / TNG)
     │                           └─────────WSS────────► XPilot Infinity
     └─ Linux/WASM client (unkernel) ──UDP over Wisp/WSS──► gateway (allowlist) ──UDP──► any listed server
```

## Linux/WASM fallback (unkernel)

The *Join* menu can still run the original X11 clients (Classic 4.5.5, XPilot NG, BloodsPilot), built from source with the patches in `src/patch-modern.sh`, inside a Linux kernel compiled to WebAssembly ([unkernel](https://github.com/pithings/unkernel), pinned in `phase2/package.json`). Needs a JSPI browser (Chrome/Edge 137+, Firefox 153+, Safari 27+).

- **Guest.** unkernel's busybox base system boots from `unkernel.wasm`; `start.sh` mounts `xpilot-root.erofs` (read lazily with HTTP Range) and chroots Xorg (`fbdev` on `/dev/fb0`, `evdev` keyboard `event0`, tablet `event2`) plus the client. The page blits `vm.frame()` to a canvas. The tablet is mapped to the canvas for menus and the welcome screen.
- **Download.** About 13 MiB over the wire (`unkernel.wasm` precompressed, `xpilot-root.erofs` zstd), ready a couple of seconds after the files arrive. The client uses about half a core in the player's browser; the server side is one Wisp gateway (a few KiB/s per player).
- **Net.** `wispBackend` carries the guest's TCP (meta list, 4401) and UDP (game) as Wisp v2 streams to the gateway, which opens the real sockets. The gateway allows TCP only to the meta server(s) on 4400–4402 and UDP (ports ≥ 1024) only to hosts the meta server currently lists (refreshed every minute, entries kept for two refreshes) — host-based, not port-based, because servers hand each client an ephemeral UDP port after contact. The check runs when a stream is created. Plus an Origin check, 4 connections per IP, 16 streams per connection.
- **Input.** Defaults: A/S turn, Shift thrust, Enter fire, Space shield, Tab mine, `\` missile, F (and Ctrl) refuel, M talk, Esc swap settings. Browser-owned keys (Ctrl+W/T/N, Ctrl+Tab, F11, Esc) need the Keyboard Lock API (Chromium) in "Fullscreen + key lock". The page drops browser key repeat (XPilot tracks press/release itself; the guest evdev device has no EV_REP) and releases all held keys on blur.
- **Latency.** Box-local key→pixel is about 6–38 ms; in real play add the WAN RTT for game packets only (the screen is local). XPilot itself ticks at 12–14 fps, which dominates.
- **Known nits.** The player shows as "name (root)" (the guest runs the client as root inside the chroot); no sound yet.

The welcome screen's **Internet** button in Classic 4.5.5 never resolved `meta.xpilot.org` (dead lookup branch, hard-coded dead IP `64.235.48.198`). `src/patch-modern.sh` always resolves and falls back to a current meta IP, so the list loads.

## Layout

- `src/` — upstream `xpilot-4.5.5.tar.bz2` and `patch-modern.sh` (modern gcc fixes + the welcome-screen meta fix). Docker builds take them as the `xpsrc` context.
- `phase2/` — the live lobby, unkernel client, and Wisp gateway (`unkernel` and `@mercuryworkshop/wisp-js` versions pinned in `package.json`)
  - `arm64/` — cross-build of the client/server for aarch64 (unkernel's guest ISA)
  - `proto/` — Debian guest provisioning (`provision.mjs`, `run-xpilot.mjs`)
  - `image/` — slim guest image (`collect.sh`, `packages.sh`, `build-image.sh` → `out/xpilot-root.erofs`)
  - `web/` — lobby (`index.html`, `lobby.mjs`) and the unkernel boot page (`start.sh`)
  - `gateway/` — `server.mjs` (static files with Range + COOP/COEP, Wisp at `/wisp/`, Origin check, per-IP cap) and `allowlist.mjs`
  - `test/` — headless Chrome e2e, allowlist and lobby tests
- `deploy/` — production compose for the droplet (Caddy TLS for play/wisp.xpilot.org, Wisp gateway), `Caddyfile`, `stage-site.sh`, `.env.example`, `compose.local.yaml`; see `deploy/README.md`
- `phase1/` — retired streamed-X11 approach; see [Appendix: Retired approaches](#appendix-retired-approaches)
- `ci/check.yml` — optional build-and-test workflow (inactive; copy into `.github/workflows/` to enable)
- `THIRD-PARTY.md` — licences of what is built on or shipped (unkernel, wisp-js, Debian packages, …)

## Run it locally

```sh
# build the guest image first, see deploy/README.md
cd phase2 && npm ci && STATIC_HOSTS=<server-ip> ALLOW_PRIVATE=1 npm run gateway
open "http://localhost:8090/"        # lobby (no ?server=); or ?server=<ip>&name=Bjorn to autostart the unkernel client
node test/browser.mjs "http://localhost:8090/?server=<server-ip>&name=Test" test/shots-local
```

The default *Join* client is [xpilot-js](https://github.com/xpilot-org/xpilot-js) (`npm i && npm run build`; `PORT=8095 node gateway/server.mjs`).

If UDP between Docker containers on a user-defined bridge is dropped, try `sysctl net.bridge.bridge-nf-call-iptables=0`. Synthetic DNS may also need `meta.xpilot.org` pinned (`--add-host` / `DNS_OVERRIDE=meta.xpilot.org=<current-meta-ip>`).

## Deploying

See `deploy/README.md`: Caddy (TLS for `play.xpilot.org` and `wisp.xpilot.org`), the Wisp gateway, and (via [xpilot-js](https://github.com/xpilot-org/xpilot-js)) XPilot JS at `/join`. The droplet stack and DNS are managed separately (private infrastructure).

## Licence

GPL-2.0-only, like XPilot ([LICENSE](LICENSE)); third-party notices in [THIRD-PARTY.md](THIRD-PARTY.md).

## Retired approaches

- **Streamed X11 sessions** (`phase1/`): the original client in a per-player container (Xvfb → x11vnc → noVNC). It worked but cost a quarter to a third of a vCPU per player plus a video round trip, so it was retired once XPilot JS and the unkernel fallback were live. The code and a `stream` compose profile are kept; see `deploy/README.md`.
- **Emscripten port of the C client** (not pursued): a smaller download, but a fork of the Xlib client to maintain. unkernel runs the existing clients unchanged, and XPilot JS covers the fast native-browser path.
