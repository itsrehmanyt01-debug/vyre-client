# VYRE desktop host integration

This folder contains the Electron main-process and preload integration layer.

## Security model

- The renderer runs with `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` and web security enabled.
- The preload exposes only the explicit `window.vyreNative` capability and process lifecycle methods.
- No generic IPC API or Node.js object is exposed to the renderer.
- The main process accepts IPC only from the packaged app document (or the configured development origin).
- External windows are denied; HTTPS links are handed to the operating system browser.
- Java is started with an argument vector and `shell: false`.

## Integration files

- `main.js`: Electron BrowserWindow lifecycle and navigation policy.
- `preload.cjs`: narrow renderer bridge.
- `register-ipc.js`: allowlisted IPC handlers and renderer-origin checks.
- `native-process-manager.js`: validated Java process lifecycle and output events.

## Current limitations

This is the desktop host integration source, not a packaged application. The repository does not yet pin/install Electron, configure a code-signing and packaging pipeline, or provide a real Java runtime/game installation flow. The current IPC bridge covers process start/stop/status only; Minecraft install, Java runtime provisioning, account authentication, updater integration and real game testing remain separate work. The tests use mock IPC and child processes and do not launch Minecraft.

Before distributing a desktop build, pin a reviewed Electron release, add a reproducible lockfile and packaging configuration, sign Windows/Linux artifacts as appropriate, and test the complete install/launch path on clean machines.
