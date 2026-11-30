# Third-party software

xpilot-play's own code (build scripts, broker, gateway, pages, tests) is GPL-2.0-only, like XPilot
([LICENSE](LICENSE)). It builds on, downloads, or ships the following.

## In this repository
- **XPilot 4.5.5** (`src/xpilot-4.5.5.tar.bz2`, unmodified upstream release from SourceForge,
  sha256 `5e40424d093c8b712170a5dff3396df63302775f42da829b8832840f359cd92a`), GPL-2.0.
  Copyright © 1991-2002 Bjørn Stabell, Ken Ronny Schouten, Bert Gijsbers, Dick Balaska and
  contributors. `src/patch-modern.sh` changes it at build time (modern gcc, welcome-screen
  meta-server fix).

## Phase 2 (in the browser), npm dependencies pinned in `phase2/package.json`
- **unkernel** `0.3.0-261129-61519ce` (<https://github.com/pithings/unkernel>, Pooya Parsa):
  GPL-2.0 (Linux kernel in `unkernel.wasm`, BusyBox in its base initramfs, unkernel's own code)
  and MIT (the JavaScript SDK). The site serves `dist/web.mjs`, `dist/_chunks/` and
  `dist/unkernel.wasm` unmodified; their notices travel in the package's `THIRD-PARTY.md`,
  `LICENSE` and `LICENSE-MIT`, and sources are at the repository above.
- **@mercuryworkshop/wisp-js** `0.5.4` (<https://github.com/MercuryWorkshop/wisp-js>),
  LGPL-3.0-or-later: the gateway's Wisp server, used unmodified as a library (the gateway wraps one
  method at runtime to enforce the allowlist; no wisp-js files are changed). With it: `ws` (MIT),
  `ipaddr.js` (MIT), `bufferutil` / `node-gyp-build` (MIT), `commander` (MIT).

## Phase 2 guest image (`xpilot-root.erofs`, built by `phase2/image/`)
Files from **Debian 13 "trixie" arm64** binary packages: Xorg (`xserver-xorg-core`, MIT/X11),
`xserver-xorg-video-fbdev`, `xserver-xorg-input-evdev`, `x11-xkb-utils`, `x11-xserver-utils`,
`xkb-data`, `xfonts-base` / `xfonts-75dpi` / `xfonts-100dpi`, `dash`, glibc (LGPL-2.1+), and
their library closure (zlib, libpng, freetype, libdrm, pixman, libX11/xcb, systemd's libudev, …).
The exact package list with versions is generated at build time (`image/out/packages.txt`) and
shipped in the image as `/usr/share/doc/xpilot-play/debian-packages.txt`, together with every
package's `/usr/share/doc/<package>/copyright`. Corresponding source: <https://snapshot.debian.org/>
(by package and version), or ask us and we will provide it.
The XPilot client in the image is built from `src/` by `phase2/arm64/`.

## Phase 1 (streamed) container image (`phase1/Dockerfile`)
Debian 12 packages installed with apt: Xvfb (MIT/X11), x11vnc (GPL-2.0+), **noVNC 1.6**
(MPL-2.0; `phase1/web/play.html` imports its `core/rfb.js` from the package, unmodified),
websockify (LGPL-3.0), tini (MIT), X fonts. Licences in each container under `/usr/share/doc/`.

## Deployment (`deploy/`)
Caddy (Apache-2.0) and Node.js (MIT) official container images, used unmodified.
