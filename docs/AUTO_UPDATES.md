# VYRE automatic updates

VYRE uses a stable-channel JSON manifest at `updates/stable.json`.

## Release process
1. Build and test the Android, Windows and Linux native packages.
2. Publish platform artifacts with HTTPS URLs, SHA-256 checksums and platform/version metadata.
3. Sign packages using the platform's trusted signing mechanism; keep signing keys outside GitHub source.
4. Update the stable manifest's version and platform entries in the same release.
5. The native app checks the manifest on startup and periodically, downloads the matching package, verifies its checksum/signature, then applies it.

## Platform behavior
- **Windows/Linux:** native updater downloads a matching package, verifies it, stages it and restarts VYRE. User data must live outside the replaceable application bundle.
- **Android:** native updater downloads the APK and launches the Android package installer. Android may require user approval; silent installation is not promised.
- **Rollback:** retain the previous app bundle until the new version starts successfully where the platform supports it.

## Security requirements
- Never install an update from an untrusted URL or without checksum/signature verification.
- Never put signing private keys in the repository, frontend bundle, or update manifest.
- Reject downgrade manifests unless the user explicitly chooses a recovery build.
- Keep Minecraft instances, worlds, mods, screenshots and settings in a separate persistent data directory.
- The browser preview can check release metadata but cannot replace an installed native application.

The initial manifest intentionally has no platform artifacts. The native updater and signed release packages are not implemented yet, so this repository currently contains the update-feed client and native bridge contract—not a working end-to-end auto-updater.
