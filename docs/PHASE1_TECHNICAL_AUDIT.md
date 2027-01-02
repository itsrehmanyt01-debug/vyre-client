# VYRE Client — Phase 1 Technical Audit

Audit date: 2027-01-01
Branch: `feature/android-minecraft-gameplay-phase3`

## Executive result

Phase 1 repository inspection is complete. The project has a substantial launcher and Android integration foundation, but it is not yet a playable Android Minecraft launcher. A successful CI build verifies compilation/tests and native artifact packaging only; it does not prove Minecraft starts or renders.

## Android architecture

- Android host: Kotlin Activity with an app-assets WebView UI, immersive landscape mode, JavaScript bridge, game-file provisioning and content import.
- Java: app-private Android Java runtime installer for Java 8/17/21/25, with checksum, ABI and runtime smoke checks.
- Game files: Vanilla Mojang metadata, client JAR, libraries and assets are provisioned and verified into private instance storage.
- Native window: VYRE-owned JNI surface/window lifecycle bridge and EGL context capture foundation.
- Renderer: GLES2 preview renderer and a scoped LWJGL-shaped GLES compatibility facade. This is not a complete LWJGL implementation or a Minecraft renderer.
- Runtime: 20 TPS lifecycle host and normalized input adapter exist, but no Minecraft game backend is registered.
- Launch safety: fail-closed gameplay gate blocks launch unless Java, game files, native stack, SDL/window, LWJGL bridge, input, game backend and renderer checks are all true.
- Current Android loader support: Vanilla provisioning only. Fabric/Quilt Android setup and Forge/NeoForge processor execution are not complete.

## ABI and native build

- Android Gradle ABI filters include `armeabi-v7a` and `arm64-v8a`.
- CI attempts to build SDL3 and LWJGL 3.4.3 native libraries for both ARM ABIs, verifies ELF machine/bitness, and stages five shared libraries per ABI.
- This is native-library build/packaging coverage, not proof of runtime JNI/API compatibility or game rendering.
- Windows desktop packaging scripts expose x64 and ia32 targets; Linux packaging targets x64. Those scripts do not establish successful release artifacts or gameplay on each architecture.
- The Android native stack currently maps modern Minecraft versions to SDL3 profiles and older versions to GLFW/LWJGL2 profiles, but only the SDL3 native set is built by the current Android workflow. GLFW and LWJGL2 are intentionally not launch-ready.

## Launcher UI and content services

- Main UI is a Vite-served web app inside Android WebView and Electron desktop.
- Modrinth API service supports project search/details/version metadata and safe install-plan creation.
- CurseForge service depends on an externally configured proxy; it is unavailable when that proxy is not configured.
- Modpack import and desktop managed-content flows exist, but Android's complete combined Modrinth/CurseForge browse-download-install-manage experience is not verified.
- Do not claim cross-source deduplication, recursive dependency installation, full installed-item deletion, or full detail/screenshots UI on Android without further implementation and tests.

## Controls

- Existing layout model validates key/mouse bindings, positions, sizes and opacity; saved layouts and an Android touch overlay exist.
- Touch input has a bounded queue and normalized key/mouse/pointer events.
- The current model does not yet cover all requested properties (shape, color, hold/toggle, grid snapping, full toolbar/side-panel workflow, complete default control set, and all in-game editor entry points).
- Most importantly, the Android input bridge is not connected to a registered Minecraft backend.

## Performance and rendering

- The project has memory-allocation bounds and native renderer capability diagnostics.
- The GLES2 triangle preview is not Minecraft gameplay and does not establish FPS.
- Sodium must not be advertised as working until a compatible OpenGL 3.2+/Vulkan-capable renderer and exact-version gameplay are validated. Legacy GLES2/GL4ES paths must not be presented as Sodium-compatible.
- No fixed FPS guarantee is supportable.

## Authentication and security

- Microsoft/Ely.by authentication remains Coming Soon until OAuth, secure credential storage and account verification are implemented and tested.
- Never display or log passwords, access tokens, refresh tokens, client secrets or signing credentials.
- Keep processor execution fail-closed until a qualified sandbox and audited handlers are available.
- Forge/NeoForge remain Coming Soon until processor execution, sandboxing and real gameplay tests pass.

## ZalithLauncher2 reuse assessment

- ZalithLauncher2 is a native Jetpack Compose/Material3 Android launcher; VYRE currently uses a WebView UI.
- Zalith's LayerController/InputMap editor cannot be dropped directly into a WebView. Reuse requires a native Activity/ComposeView bridge or a deliberate migration of the relevant UI surface.
- Before importing modules, verify Android Gradle Plugin, Kotlin, Compose, SDK and dependency compatibility; preserve upstream GPL-3.0 notices and clearly label the modified launcher as an unofficial modified version.
- Reuse should be selective and tested; do not replace VYRE's Android integration wholesale.

## Phase 1 exit criteria

- [x] Repository structure, current branch and CI workflow inspected.
- [x] Android host, provisioning, native window, renderer, runtime and launch-gate paths inspected.
- [x] ABI build targets and current native backend limitations documented.
- [x] UI, content services, controls, performance and authentication status documented.
- [x] ZalithLauncher2 integration constraints documented.
- [ ] Physical-device gameplay test — intentionally belongs to later implementation/validation, not an audit-only exit criterion.
- [ ] ARM32 and ARM64 runtime gameplay validation — not yet claimed.

**Phase 1 status: audit complete.** This status does not mean Phase 2 or playable gameplay is complete.
