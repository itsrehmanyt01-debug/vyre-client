# Third-party native build notices

VYRE's Android native-runtime CI uses build scripts from
[FlameLauncher-SDL3](https://github.com/FlameLaunchers/FlameLauncher-SDL3), pinned to
commit `26baafb37b72bf2dc025f7ea225b5d52d4a9d56c`, to build Android SDL3 and
LWJGL 3.4.3 native libraries for both `arm64-v8a` and `armeabi-v7a`.

The upstream build-script repository is licensed under **GNU AGPL-3.0**; see its
[LICENSE](https://github.com/FlameLaunchers/FlameLauncher-SDL3/blob/26baafb37b72bf2dc025f7ea225b5d52d4a9d56c/LICENSE)
and
[NOTICE](https://github.com/FlameLaunchers/FlameLauncher-SDL3/blob/26baafb37b72bf2dc025f7ea225b5d52d4a9d56c/NOTICE).

The resulting third-party components retain their own licenses:
- **LWJGL** — BSD 3-Clause.
- **SDL3** — zlib license.

The Android workflow verifies ELF architecture and stages native libraries for both
Android ARM ABIs. This is build/packaging coverage only. It does not supply a
complete GLFW implementation for Minecraft versions that require GLFW, an LWJGL 2
Android backend, or a validated Minecraft renderer/game backend. Native library
presence is not evidence of working gameplay.
