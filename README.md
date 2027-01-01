# VYRE CLIENT

A cross-platform Minecraft Java launcher project targeting Android, Windows and Linux.

## Current verified state

VYRE is an active launcher foundation, not yet a fully production-ready Minecraft launcher.

### Android (early native build)
- Native Android APK project and WebView host are added, with a dedicated GitHub Actions debug-APK build.
- Modrinth `.mrpack` import downloads and SHA-512 verifies the archive, validates ZIP paths, verifies required mod files by SHA-1, and imports client overrides into app-private instance storage.
- Android Java 8/17/21/25 runtime installer is implemented with pinned SHA-256, ABI validation, safe extraction and JVM smoke test.
- VYRE-owned Android OpenGL ES 2.0 renderer bootstrap, scoped LWJGL-shaped compatibility facade, and Android display/window lifecycle adapter are implemented. The facade maps a documented GLES2-compatible subset (shader/program, uniforms, vertex attributes, draw calls, buffers and texture bindings) to Android GLES20 and rejects unsupported fixed-function calls with explicit errors. This is not a drop-in org.lwjgl replacement and is not yet a Minecraft renderer. The display adapter provides immersive landscape mode, launcher-state restoration, real display metrics, surface-size/context-generation diagnostics, and Activity pause/resume handling; Android remains a single-activity surface rather than a desktop-resizable window.
- VYRE engine runtime host foundation is added on Android: a dedicated 20 TPS lifecycle loop, pause/resume/stop handling, normalized input-event dispatch contract, and version-specific backend interface. The native touch input queue is now owned by this runtime host, but no Minecraft backend is registered yet; Android gameplay input is therefore still not connected to Minecraft and the host correctly reports that no backend is available.
- Android Vanilla Minecraft game-file provisioning is implemented: official Mojang version metadata, client JAR, library artifacts, asset index and asset objects are downloaded into app-private storage and SHA-1 verified.
- Android game-file provisioning currently supports Vanilla only. Android Fabric/Quilt setup, native rendering, game launch and physical-device gameplay testing remain incomplete; installed files are not yet playable.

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
- Android Fabric/Quilt loader setup, native rendering, playable launch integration and physical-device testing. Android Vanilla game-file and Java runtime provisioning are implemented but not yet validated on a physical device.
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

Modrinth resource packs and shaders can be installed into their standard instance folders after SHA-512/size verification. Modrinth .mrpack packs can be imported into the default desktop instance for Vanilla, Fabric and Quilt, including required files, client overrides, matching game/loader metadata and Java runtime setup. Android has an early native APK host, verified `.mrpack` importer, Android-native Java runtime installer, and Vanilla Minecraft game-file provisioning into app-private storage. Fabric/Quilt Android adapters, native rendering, launch and device gameplay testing are still pending. Forge/NeoForge packs remain Coming Soon; optional pack files are skipped. Local skin/cape PNG painting and export do not upload cosmetics to accounts. Do not treat a successful CI build as proof of in-game installation.


## Managed Modrinth content

The desktop Modrinth view supports SHA-512 and byte-size verified installs of compatible Fabric/Quilt mods, resource packs into `resourcepacks/`, and shader packs into `shaderpacks/`. Modrinth modpack releases can be downloaded and verified into `modpacks/` as .mrpack archives. Modrinth .mrpack import parses the manifest, installs required dependencies with SHA-1/size checks, applies client overrides without overwriting existing files, and prepares Vanilla/Fabric/Quilt metadata plus Java. The current workflow imports into the default instance; dedicated multi-instance management and optional-file selection are still pending. Forge/NeoForge packs remain blocked until processor execution is safely sandboxed. Managed files use per-folder ownership receipts; uninstall support is scoped to VYRE-managed files only.

The Cosmetics page supports local pixel painting and PNG export for valid skin/cape texture dimensions. It is not an online account skin/cape uploader.


## Minecraft version target

The Android compatibility target is Minecraft Java Edition 1.8 through the latest stable release available at build time. Compatibility is version-family-specific (legacy LWJGL2, LWJGL3/GLFW, and any future metadata-verified backend). No version is marked playable until its Java runtime, matching native bindings, window, renderer and input path pass real-device gameplay validation. See [the Phase 3 compatibility plan](docs/PHASE3_VERSION_COMPATIBILITY.md).

## VYRE Android engine track (in development)

VYRE is implementing its own Android launcher/runtime integration rather than embedding another launcher's application or engine. Minecraft's game code remains the official Mojang-distributed game; VYRE owns the surrounding Java runtime provisioning, version/library installation, loader metadata integration, process lifecycle, Android rendering/input bridge and control editor.

### Implemented foundation
- VYRE-branded keyboard/mouse control-layout editor and native Android Pojav-style touch-button overlay on the VYRE renderer preview.
- Default WASD, jump, sneak, sprint, inventory, drop, left-click and right-click layout.
- Drag-to-position controls, key/mouse binding selection, opacity adjustment, add/remove controls, multiple named layouts, local persistence and default reset.
- Native Android overlay validates saved layouts, supports simultaneous touch buttons and emits paired key/mouse down/up events using GLFW-compatible codes into a bounded native event queue. Held controls are released on touch cancellation, app pause, preview close and activity teardown.
- Versioned layout schema with strict bounds, binding allowlist, duplicate-ID checks and layout-count limits.

### Not yet implemented or verified on Android
- Minecraft gameplay integration: the overlay is currently attached to VYRE's native GLES preview surface, not a running Minecraft renderer. The input queue exposes events for the future game loop, but Minecraft is not yet consuming them.
- Android Java runtime downloads, ABI-specific runtime extraction and verification (implemented; physical-device validation pending).
- VYRE-owned GLES2 native surface, preview, scoped LWJGL-shaped-to-GLES2 facade, and Android display/window lifecycle adapter (implemented; physical-device GPU/orientation/context-loss validation pending; not Minecraft rendering).
- Android Vanilla Minecraft client/library/assets provisioning (implemented; physical-device validation pending) and launch lifecycle.
- Full/drop-in LWJGL 2/3 compatibility, broader GLES3 profile, Minecraft rendering integration and wiring the native input queue into the actual Minecraft keyboard/mouse backend. The current facade covers only a scoped GLES2-compatible subset, and the preview validates VYRE's own surface/render loop—not Minecraft. The preview can display saved touch controls and enqueue GLFW-style keyboard/mouse press/release events; no Minecraft process is currently consuming those events. Display diagnostics expose Android pixel size, density, refresh rate, orientation, EGL surface size, context recreation count and rendered-frame count; frame pacing remains platform-managed by GLSurfaceView/EGL.
- Android Fabric and Quilt installation/launch adapters. Desktop Fabric/Quilt support does not imply Android support.
- Physical-device gameplay testing across Minecraft versions and GPU/Android combinations.

The runtime compatibility plan targets Java 8 for older Minecraft releases, Java 17 for the 1.17–1.20.4 generation, and Java 21 for 1.20.5+; exact version metadata and platform ABI requirements must still be checked before provisioning. No Android launch capability is advertised until the full runtime, renderer and input path is implemented and tested.
