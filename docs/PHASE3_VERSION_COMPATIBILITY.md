# VYRE Android — Minecraft 1.8 to Latest Compatibility Plan

Status: target scope and compatibility requirements; not a claim of playable support.

## Target

VYRE's Android version target is Minecraft Java Edition 1.8 through the latest stable release available at build time. A version is supported only after its complete runtime profile passes automated checks and real-device gameplay validation. A version appearing in the selector or having downloaded files is not proof of support.

## Compatibility families

| Minecraft family | Required compatibility work | Current VYRE status |
|---|---|---|
| 1.8–1.12.x | Legacy LWJGL 2 API, matching native libraries, legacy input/window behavior, Java 8-compatible runtime | Profile identified; Android LWJGL2 implementation and gameplay are not complete |
| 1.13–1.16.x | LWJGL 3 / GLFW path, version-matched Java and libraries, renderer and input bridge | Profile identified; Android GLFW implementation and gameplay are not complete |
| 1.17–1.20.4 | Modern Java 17-era versions, LWJGL 3 / GLFW path, version-specific argument and library handling | Provisioning foundation exists; Android GLFW implementation and gameplay are not complete |
| 1.20.5–1.21.x | Java 21-era versions, LWJGL 3 / GLFW path, exact metadata-driven dependency resolution | Provisioning foundation exists; Android GLFW implementation and gameplay are not complete |
| Newer releases | Select the runtime and window backend from official version metadata and verified release requirements; add a backend adapter when Mojang changes the platform API | Not yet validated; no forward-compatibility claim |

The table describes broad compatibility families, not a promise that every patch release has identical requirements. The official version JSON and library downloads remain the source of truth for each installed version.

## Required launch pipeline

1. Read the selected version's official metadata and inherited metadata chain.
2. Resolve its Java major version, argument rules, assets, client JAR and platform-specific libraries.
3. Resolve the exact LWJGL version and the matching Android native backend. Never mix LWJGL Java bindings and native binaries from different versions.
4. For legacy LWJGL2 versions, provide a real LWJGL2-compatible Android window/input/native implementation; an LWJGL3/SDL3 library set is not a substitute.
5. For GLFW-based LWJGL3 versions, implement the GLFW API surface Minecraft actually uses, backed by Android's window, EGL and input lifecycle.
6. For any SDL-based release, use that release's exact SDL/LWJGL binding contract and native build. Do not infer SDL support merely because SDL3 libraries are packaged.
7. Connect the official game entry point, input queue, window lifecycle, audio and renderer. Keep the launch gate closed until each required integration reports ready.
8. Test world creation/loading, movement, mouse/touch input, pause/resume, context loss, resource reload and clean shutdown on physical ARM32 and ARM64 devices where supported.

## Runtime policy

Use official version metadata's javaVersion.majorVersion when present. For older metadata without that field, use a tested version mapping. Do not assume the nearest installed Java runtime is compatible simply because its major version is greater. Runtime selection must satisfy the game's actual compatibility requirements and be verified with the selected version.

## Release acceptance

A Minecraft version may be marked **Supported** only when all of these pass:

- Correct Java runtime starts and reports the expected version.
- Every required artifact is present and hash-verified.
- Java LWJGL bindings match the packaged native libraries exactly.
- The selected window backend initializes on Android and owns a valid surface/context.
- Minecraft renders a real game frame through the supported renderer.
- Touch and physical input reach Minecraft with correct press/release behavior.
- A world can be entered, played, paused/resumed and exited without a crash.
- The result is recorded separately for each tested Android ABI/device/GPU profile.

Until those checks pass, show the version as **Experimental / Not yet playable**, not Supported. Forge and NeoForge remain Coming Soon until their processors are safely sandboxed and separately tested.
