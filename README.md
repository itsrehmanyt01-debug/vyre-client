# VYRE CLIENT

A cross-platform Minecraft Java launcher project targeting Android, Windows and Linux.

## Current verified state

VYRE is an active launcher foundation, not yet a fully production-ready Minecraft launcher.

### Android (early native build)
- Native Android APK project and WebView host are added, with a dedicated GitHub Actions debug-APK build.
- Modrinth `.mrpack` import downloads and SHA-512 verifies the archive, validates ZIP paths, verifies required mod files by SHA-1, and imports client overrides into app-private instance storage.
- Android modpack import is **file import only** at this stage. Android Java runtime, Minecraft game-file provisioning, loader setup, and actual game launching are not implemented; imported packs are not yet playable on Android.

### Desktop (Windows + Linux)
- Electron desktop host with context-isolated preload and allowlisted IPC.
- Windows NSIS and Linux AppImage/DEB packaging workflows.
- Verified Mojang game-file and Java-runtime download/install pipeline.
- Vanilla offline launch wiring with shell-free process management.
- Fabric and Quilt metadata/install/launch integration.
- Forge and NeoForge installer inspection, normalized client/server processor plans, official Maven tool-dependency resolution, verified input preflight and restricted deterministic built-in handlers.
- Forge/NeoForge processor execution remains fail-closed: arbitrary installer code and complex mapping/bytecode transformations are never run without a qualified OS sandbox and audited task implementations.
- Modrinth/CurseForge discovery, loader-aware performance profiles, and verified one-click Modrinth mod installation for Fabric/Quilt desktop instances (required dependency resolution, SHA-512 and byte-size verification, and managed-file receipts).
- Verified Modrinth resource-pack and shader installation plus .mrpack import are implemented for Vanilla, Fabric and Quilt packs. Import verifies required mod files, installs client overrides, provisions the matching Minecraft/loader metadata and Java runtime; Forge/NeoForge modpacks remain Coming Soon. Skin/cape PNG preview and basic pixel painting/export are implemented locally; online account upload/equip remains incomplete.
- Native update manifest checking exists, but signed artifact publishing and end-to-end native update installation are not complete.

### Not yet complete / not yet verified
- Real Minecraft gameplay installation and launch testing on Windows and Linux.
- Full Forge/NeoForge processor coverage and end-to-end playable profiles.
- Automated OptiFine installer.
- Microsoft and Ely.by authentication are marked **Coming Soon** until secure OAuth, token storage and account verification are implemented and tested.
- Forge/NeoForge modpack import pending processor sandboxing; optional Modrinth pack files are skipped by default. Full skins/capes account management remains incomplete.
- Android Java/runtime integration, Minecraft game-file provisioning, loader setup, playable launch integration and physical-device testing.
- Signed release artifacts and production auto-update installation.
- Installer size optimization (the 50–60 MB target is not yet validated).

A green CI run confirms tests/builds/packages only. It does not prove that Minecraft gameplay works. Browser preview cannot launch Minecraft.

## Development

- Node.js 20+
- `npm install`
- `npm run dev`

## Build and test

- `npm run build`
- `npm test`
- `npm run desktop:package:win`
- `npm run desktop:package:linux`

## Security

- Never commit OAuth tokens, API secrets, signing keys or personal account data.
- Do not execute installer-supplied processor commands outside a qualified sandbox.
- Keep game instances and user data separate from replaceable application files.


## Cosmetics preview status

The desktop UI includes a local PNG preview for Minecraft skin textures (64×64 or legacy 64×32) and cape textures (64×32), with a 2 MB file-size limit and original-file download. This is a local preview utility only: it does **not** edit textures, upload/equip skins or capes, or sync them to a Minecraft account. Secure Microsoft/Ely.by authentication and provider-supported cosmetic upload APIs are still required for in-game account changes.

Modrinth resource packs and shaders can be installed into their standard instance folders after SHA-512/size verification. Modrinth .mrpack packs can be imported into the default desktop instance for Vanilla, Fabric and Quilt, including required files, client overrides, matching game/loader metadata and Java runtime setup. Android has an early native APK host and verified `.mrpack` file importer into app-private storage, but Android Java runtime/game-file provisioning/loader setup/launch are not implemented yet. Forge/NeoForge packs remain Coming Soon; optional pack files are skipped. Local skin/cape PNG painting and export do not upload cosmetics to accounts. Do not treat a successful CI build as proof of in-game installation.


## Managed Modrinth content

The desktop Modrinth view supports SHA-512 and byte-size verified installs of compatible Fabric/Quilt mods, resource packs into `resourcepacks/`, and shader packs into `shaderpacks/`. Modrinth modpack releases can be downloaded and verified into `modpacks/` as .mrpack archives. Modrinth .mrpack import parses the manifest, installs required dependencies with SHA-1/size checks, applies client overrides without overwriting existing files, and prepares Vanilla/Fabric/Quilt metadata plus Java. The current workflow imports into the default instance; dedicated multi-instance management and optional-file selection are still pending. Forge/NeoForge packs remain blocked until processor execution is safely sandboxed. Managed files use per-folder ownership receipts; uninstall support is scoped to VYRE-managed files only.

The Cosmetics page supports local pixel painting and PNG export for valid skin/cape texture dimensions. It is not an online account skin/cape uploader.
