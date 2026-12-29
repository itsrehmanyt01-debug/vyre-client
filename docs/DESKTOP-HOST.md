# VYRE desktop host integration

This folder contains the Electron main-process, preload and native runtime integration layer.

## Security model

- The renderer runs with `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` and web security enabled.
- The preload exposes only explicit `window.vyreNative` operations; no generic IPC API or Node.js object is exposed.
- The main process accepts IPC only from the packaged app document (or configured development origin).
- External windows are denied; HTTPS links are handed to the operating system browser.
- Java process execution uses an argument vector and `shell: false`.
- Runtime files are downloaded only from HTTPS URLs, streamed to temporary files, checked for exact size and SHA-1, then atomically moved into the per-user runtime directory.
- Runtime paths reject traversal, duplicate entries and unsafe symbolic links. Executable bits are applied to files marked executable by Mojang metadata.

## Integration files

- `main.js`: Electron BrowserWindow lifecycle and navigation policy.
- `preload.cjs`: narrow renderer bridge, including Java runtime installation.
- `register-ipc.js`: allowlisted IPC handlers and renderer-origin checks.
- `native-process-manager.js`: validated Java process lifecycle and output events.
- `native-file-installer.js`: streaming, checksum-verified runtime file installer.

## Current limitations

The desktop host can now provision the Mojang Java runtime files and start/stop a Java process through its native bridge. This is not yet a complete Minecraft installer or playable launcher. Minecraft client/libraries/assets download orchestration, safe native archive extraction, version JSON installation, loader installation, account authentication, launch-flow wiring and real game testing remain unfinished. The process manager tests use mock child processes; runtime installer tests use local fake HTTP responses.

The Windows/Linux CI artifacts package the desktop shell and web UI only. They are not signed, and a successful package build does not mean Minecraft can already be played. Before distribution, test on clean Windows/Linux machines with a real Mojang runtime and game profile.
