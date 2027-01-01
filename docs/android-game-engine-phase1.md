# Android Minecraft Engine — Phase 1 Integration Contract

## Goal

Move VYRE from a launcher that installs Minecraft files and previews an independent GLES surface to a real Android Java Edition runtime. This phase is an integration foundation; it does **not** enable gameplay or mark any loader as playable.

## Current verified boundaries

- Android Java runtimes can be installed and smoke-tested independently.
- Vanilla, Fabric, and Quilt version metadata and library files can be provisioned.
- The app packages Android ARM32 and ARM64 native libraries and checks ELF ABI compatibility.
- The current GLES surface renders VYRE's preview triangle. It is not Minecraft's renderer.
- The native input path accepts physical keyboard/mouse, editable touch buttons, a four-direction movement joystick, and relative camera-look gestures. Events are bounded and queued, but no Minecraft backend consumes them yet.
- The Android bootstrap can resolve a Java command and classpath, but deliberately returns `launchReady: false`.
- The existing LWJGL-shaped GLES2 facade is a small VYRE API subset, not an implementation of the complete LWJGL/GLFW contract.

## Required integration architecture

1. **Runtime provider**
   - Select a Java runtime from the version metadata's required Java major.
   - Verify ABI, executable, runtime version, and private app-owned paths.
   - Keep JVM options and classpath arguments as an argument array; never build a shell command string.
   - Keep credentials out of process arguments, logs, and diagnostics.

2. **Window-system provider**
   - Implement the window system expected by each Minecraft/LWJGL version family.
   - LWJGL 2 and GLFW-based LWJGL 3 must remain separate backends.
   - SDL3 versions must use an SDL3 Android lifecycle and event loop; packaging `libSDL3.so` alone is not sufficient.
   - Surface creation, resize, pause, resume, and destruction must be marshalled to the backend's owning thread.

3. **Renderer provider**
   - Connect the game's actual rendering calls to a supported Android graphics API.
   - GLES2 preview shaders cannot be presented as a Minecraft renderer.
   - Validate shader, buffer, texture, framebuffer, synchronization, and context-loss behavior on physical GPUs.
   - Register a version-family adapter only after the real client renders and survives lifecycle changes.

4. **Input and audio**
   - Translate VYRE's bounded input queue into the selected backend's real keyboard, mouse, touch, and controller events.
   - Add text/IME input, pointer capture, scroll, focus-loss release, and audio output.
   - Test pause/resume and surface recreation to prevent stuck controls or native resource leaks.

5. **Game and loader bootstrap**
   - Launch the official client main class with verified libraries and assets.
   - Apply Fabric/Quilt launch profiles and their classpath/arguments without dropping inherited metadata.
   - Only enable Sodium after a Fabric/Quilt game reaches a real world and the renderer is compatible.
   - Keep Forge/NeoForge marked Coming Soon until processor execution, sandboxing, and gameplay tests pass.

## Phase 1 acceptance gates

- [x] Select a maintained upstream integration candidate and pin the audit baseline: [Amethyst-Android](https://github.com/AngelAuraMC/Amethyst-Android), branch `v3_openjdk`, commit `b0c24f8b7646aeda6dba23bdbb1c71d778ef904f` (LGPL-3.0). Its source tree contains an Android GLFW stub, EGL bridge, native JVM launcher, and versioned LWJGL component jars. This is an integration candidate, not yet vendored or connected to VYRE.
- [ ] Complete a license/dependency review and isolate the smallest required upstream modules before copying or linking source. Preserve LGPL notices and source availability.
- [ ] Build native dependencies for `armeabi-v7a` and `arm64-v8a`; inspect ELF machine and bitness for every shipped library.
- [ ] Add an Android Activity/native lifecycle bridge with explicit start, pause, resume, resize, and stop handling.
- [ ] Prove a native window can be created and destroyed repeatedly without leaking or retaining a stale surface.
- [ ] Add automated tests for backend selection, ABI rejection, and lifecycle state transitions.
- [ ] Keep `launch`, `fabricLaunch`, `quiltLaunch`, `minecraftInputConnected`, and `renderingBridge` false until their corresponding end-to-end tests pass.

## Selected upstream reference

The existing VYRE GLES2 facade is not a substitute for the Android GLFW implementation. The chosen investigation baseline is Amethyst-Android at the exact commit above. Its README documents a real Android Java Edition stack with an Android GLFW stub, JNI/EGL bridge, custom LWJGL components, and a native JVM launcher. VYRE should adapt these pieces behind its own interfaces rather than claim the preview renderer is Minecraft. The upstream project is LGPL-3.0, so redistribution and source-offer obligations must be handled before shipping copied or linked components.

## Phase 2 and later

- **Phase 2 input foundation (implemented, not gameplay-validated):** the native overlay now has a multi-touch movement joystick and right-side relative camera-look zone. Both feed the bounded VYRE input queue; the GLFW-shaped adapter exposes key, mouse-button, and relative cursor-delta callbacks. Focus-loss/preview-close resets joystick state and releases held inputs. A concrete Minecraft backend and end-to-end gameplay test are still missing.
- **Phase 2 remaining:** real LWJGL/GLFW or SDL window/event backend and Android lifecycle.
- **Phase 3:** Minecraft client bootstrap and actual renderer bridge.
- **Phase 4:** input, audio, resource-pack and mod-loader gameplay validation.
- **Phase 5:** device matrix, RAM presets, Sodium compatibility, and release hardening.

## Non-goals for this phase

Do not treat a successful APK build, a loaded shared library, an ELF check, a Java `-version` probe, or a rendered preview triangle as proof that Minecraft is playable. Do not advertise ARM32/ARM64 gameplay support until each ABI has completed real-device gameplay tests.
