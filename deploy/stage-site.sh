#!/bin/sh
# Assemble deploy/site/ (what Caddy serves at play.xpilot.org) from the pinned unkernel build,
# phase2/web and the guest image built by phase2/image (npm run image).
set -eu
cd "$(dirname "$0")"; P=../phase2
[ -d $P/node_modules/unkernel ] || (cd $P && npm ci --ignore-scripts)
# ARTIFACTS=dir: take the prebuilt disks (xpilot-root.erofs, xpilot-ng.erofs, bloodspilot.erofs) from one folder
if [ -n "${ARTIFACTS:-}" ]; then IMAGE=${IMAGE:-$ARTIFACTS/xpilot-root.erofs}; CLIENTS_DIR=${CLIENTS_DIR:-$ARTIFACTS}; fi
IMG=${IMAGE:-$P/image/out/xpilot-root.erofs}
[ -f "$IMG" ] || { echo "missing $IMG: build it with (cd phase2 && npm run image)"; exit 1; }
mkdir -p site; find site -mindepth 1 -delete; mkdir -p site/unkernel   # keep the dir: Caddy bind-mounts it
cp $P/web/index.html $P/web/lobby.mjs $P/web/start.sh site/
sed -i 's|<head>|<head><meta name="wisp" content="wss://'"${WISP_HOST:-wisp.xpilot.org}"'/wisp/">|' site/index.html
D=$P/node_modules/unkernel/dist
cp -r $D/web.mjs $D/_chunks $D/unkernel.wasm site/unkernel/      # browser build only (no node/cli/virgl)
cp "$IMG" site/xpilot-root.erofs
# extra clients (phase2/clients: docker build ... --output phase2/clients/out), optional
CL=${CLIENTS_DIR:-$P/clients/out}
for f in xpilot-ng.erofs bloodspilot.erofs; do if [ -f "$CL/$f" ]; then cp "$CL/$f" site/; else echo "note: no $CL/$f (that client will fall back to classic)"; fi; done
find site/unkernel site/index.html site/lobby.mjs -type f \( -name '*.wasm' -o -name '*.mjs' -o -name '*.js' -o -name '*.html' \) | while read -r f; do
  gzip -9kf "$f"; if command -v brotli >/dev/null; then brotli -kf "$f"; fi; done
( cd site && find . -type f ! -name '*.gz' ! -name '*.br' -exec sha256sum {} + | sort -k2 > SHA256SUMS )
du -sh site; ls -la site site/unkernel | head -40
