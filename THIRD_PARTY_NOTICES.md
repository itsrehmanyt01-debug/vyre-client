# Third-party native build notices

VYRE's Android arm64 native-runtime CI currently uses the build scripts from
[FlameLauncher-SDL3](https://github.com/FlameLaunchers/FlameLauncher-SDL3), pinned to
commit `26baafb37b72bf2dc025f7ea225b5d52d4a9d56c`, to build the Android SDL3 and
LWJGL 3.4.3 native libraries. The upstream build-script repository is licensed
under **GNU AGPL-3.0**; see its [LICENSE](https://github.com/FlameLaunchers/FlameLauncher-SDL3/blob/26baafb37b72bf2dc025f7ea225b5d52d4a9d56c/LICENSE)
and [NOTICE](https://github.com/FlameLaunchers/FlameLauncher-SDL3/blob/26baafb37b72bf2dc025f7ea225b5d52d4a9d56c/NOTICE).

The resulting third-party components retain their own licenses:
- **LWJGL** — BSD 3-Clause.
- **SDL3** — zlib license.

This build pipeline presently targets the Minecraft 26.3+ SDL3/LWJGL 3.4.3
native stack on Android arm64-v8a only. It does not supply a GLFW implementation
for Minecraft versions that still require GLFW, nor an LWJGL 2 Android backend.
It is not, by itself, evidence of a working Minecraft renderer or gameplay.
