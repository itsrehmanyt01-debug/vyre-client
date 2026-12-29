# VYRE desktop packaging

## Supported package targets

- Windows x64: NSIS installer (.exe)
- Linux x64: AppImage and Debian package (.deb)

The packaging toolchain is pinned in `package.json`: Electron 45.8.2 and electron-builder 26.18.1. The GitHub Actions workflow `.github/workflows/desktop-build.yml` runs on demand or for version tags beginning with `v`. Successful jobs publish downloadable workflow artifacts for 14 days.

## Local commands

- `npm install`
- `npm run test`
- `npm run desktop:start` builds the web UI and opens the Electron shell.
- `npm run desktop:package:win` creates the Windows x64 NSIS installer (run on Windows).
- `npm run desktop:package:linux` creates Linux x64 AppImage and DEB packages (run on Linux).

## Important limitations

These packages contain the VYRE desktop shell and current web UI. They do **not** make Minecraft playable yet. Java runtime installation, Minecraft libraries/assets download and extraction, loader installation, authenticated accounts, and end-to-end game launch still need implementation and testing. The process manager is a host foundation, not a complete Minecraft installer/launcher.

Artifacts are unsigned. Windows SmartScreen warnings may appear; Linux package compatibility depends on the target distribution. macOS and ARM packages are not configured in this milestone. A committed npm lockfile is still required before calling dependency installation fully reproducible.
