# Extra clients: XPilot NG and BloodsPilot

The page can run three X11 clients, built from their original sources (build-only changes such as a newer config.sub), in the same guest:

| Client | Source | Disk |
|---|---|---|
| classic 4.5.5 | xpilot-org/xpilot-classic | `xpilot-root.erofs` (base image) |
| XPilot NG 4.7.3 | [ksoderbl/xpilot-ng](https://github.com/ksoderbl/xpilot-ng) | `xpilot-ng.erofs` (~2.0 MB) |
| BloodsPilot | [ksoderbl/bloodspilot-clients](https://github.com/ksoderbl/bloodspilot-clients) | `bloodspilot.erofs` (~1.4 MB) |

The NG and BloodsPilot clients are cross-compiled for aarch64 (Debian trixie) and packed
into small erofs disks with their non-glibc libs. The page attaches them as extra lazily
loaded disks, and `start.sh` mounts the one it needs under `/run/ng` or `/run/bp`. They are
GPL-2.0; each disk carries `COPYING` and `SOURCE` (repo + commit).

    sudo docker build -f phase2/clients/Dockerfile --output type=local,dest=phase2/clients/out phase2/clients

then `CLIENTS_DIR=phase2/clients/out deploy/stage-site.sh` picks them up.
