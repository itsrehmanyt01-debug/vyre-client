# VYRE CLIENT — Product Roadmap

VYRE targets Minecraft Java from 1.8.9 through the latest release, with a separate compatibility path for legacy versions.

## Product requirements

- Minecraft version manifest: release, snapshot, old alpha/beta where technically supported; 1.8.9 and current releases.
- Loader profiles: Vanilla, Fabric, Forge, NeoForge, Quilt and OptiFine where the game version supports them.
- Modrinth-first discovery: mods, modpacks, resource packs, shader packs and datapacks; CurseForge provider can be added when an API key and terms-compliant integration are supplied.
- One-click installation with version/loader compatibility filtering, required dependency resolution, optional dependency prompts, SHA-512 verification, safe filenames and rollback.
- Accounts: Microsoft OAuth with PKCE/device flow as permitted by Microsoft; local/offline profiles for legitimate offline use; Ely.by auth only through its documented supported authentication flow. Never collect passwords directly.
- Profiles, custom skin/cape management, per-instance folders, import/export and backups.
- Cross-platform targets: Android, Windows and Linux, with platform-specific Java runtime provisioning and process launch adapters.
- Low-end performance profiles and clear memory/graphics controls. No guaranteed FPS claims; results depend on device, game version, render distance, drivers and mods.

## Built-in performance recommendations

Fabric/Quilt: Sodium, Lithium, FerriteCore, ImmediatelyFast, Entity Culling, ModernFix and compatibility add-ons only when their version metadata confirms support.

Forge/NeoForge: Embeddium and compatible memory/rendering optimizers such as FerriteCore, Entity Culling and ModernFix, only when supported by the exact target version.

Legacy Forge 1.8.9/1.10.2/1.11.2/1.12.2: a distinct FoamFix memory-optimization profile, with the exact release still verified against Modrinth metadata. BetterFPS, Patcher and other CurseForge-only projects are not silently installed through the Modrinth path. OptiFine and Vanilla require a separate installer/compatibility path. Modern Sodium is not a 1.8.9 mod.

These are recommendations, not bundled third-party binaries. The launcher should query Modrinth, show the selected versions and dependencies, then ask for confirmation before downloading/installing. Never silently install incompatible or untrusted files.

## Engineering milestones

1. Responsive UI and persistent local settings.
2. Modrinth search, project detail and version filtering.
3. Instance model, manifests and safe download/cache layer.
4. Loader installers and dependency graph.
5. Java runtime manager and native launch process (desktop runtime file provisioning and process host prototype implemented; game installation/launch wiring remains).
6. Microsoft/Ely.by auth adapters and local profiles.
7. Skin/cape and instance asset management.
8. Modpacks, resource packs, shader packs and import/export.
9. Android/Windows/Linux packaging, signing and device testing.

## Current repository status

The repository contains a responsive launcher UI, a desktop Electron host prototype, verified vanilla/Fabric install-plan paths, offline launch wiring, and a Modrinth-based performance-mod installer. These are partial foundations, not a complete or production-ready launcher. Real Windows/Linux gameplay, online authentication, additional loaders, Android native support, packaging/signing and device testing remain incomplete.

## Native process host contract (current milestone)

The web layer now prepares a validated, shell-free Java process request and exposes native bridge methods to start, stop and inspect a Minecraft process. The host contract is:

- `startMinecraftProcess({ executable, args, cwd, environment, shell: false, captureStdout, captureStderr })` returns a stable `processId`.
- `stopMinecraftProcess({ processId })` requests graceful termination; the host should escalate only after a bounded grace period.
- `getMinecraftProcessStatus({ processId })` returns running/exited state and exit code when available.
- Native hosts must stream stdout/stderr as structured events, avoid shell invocation, validate all paths again on the native side, and enforce per-platform permissions.
- Android, Windows and Linux each still need a real native implementation, process-event transport, Java runtime integration, packaging and device testing. The browser preview cannot launch Minecraft.

## Desktop Java process manager prototype

A Node-side desktop host module now exists at `desktop/native-process-manager.js`. It validates absolute Java executable and instance paths, permits only Java executable names, starts with an argument array and `shell: false`, captures stdout/stderr events, tracks exit status, and supports graceful termination with a bounded forced-stop fallback. Its tests use a fake child process, so CI verifies lifecycle logic without launching a real game.

**Integration status:** this module is not yet wired into an Electron/Tauri desktop shell, and it has not been exercised with a real Java runtime or Minecraft installation. Android still needs a separate native implementation (for example, a platform-specific Kotlin service/bridge). This milestone is the tested desktop process-manager core, not a distributable launcher or proof that Minecraft can already be played.

## Electron desktop host integration source

The repository now includes an Electron main-process entry point, a context-isolated preload bridge, and a narrow IPC adapter for native Java process start/stop/status. Renderer access is restricted to explicit methods; Node integration is disabled, navigation is constrained to the app document/origin, and external HTTPS windows are delegated to the system browser. Mock IPC tests cover allowed channels and untrusted renderer rejection.

This is integration source only: Electron is not yet pinned/installed in the project, no desktop installer is packaged or signed, and no real Java/Minecraft install-and-play test has been performed. See `docs/DESKTOP-HOST.md` before the packaging milestone.


## Verified Java runtime provisioning milestone

The Electron host now exposes `installJavaRuntime({ runtimePlan, files })` through a narrow preload method. The main process installs Mojang runtime manifest entries beneath the app's per-user `runtimes/<component>/<version>` directory. File downloads are streamed, bounded by expected size, SHA-1 checked before promotion, and executable permissions are applied according to metadata. Path traversal, duplicate entries, non-HTTPS URLs and escaping symlinks are rejected. CI tests use temporary directories and fake responses; they do not download a full runtime from Mojang or verify an actual Java executable. The next native-engine step is Minecraft client/library/assets installation and safe native archive extraction, followed by wiring a resolved launch config to the process manager.


## Minecraft game files installer milestone

The web layer can now combine a vanilla client/library install plan with a parsed asset index into a single instance-scoped file plan. Every entry must have an HTTPS URL, exact byte size and SHA-1; duplicate and traversal paths are rejected. The Electron preload exposes only a dedicated game-files installation method. Main-process IPC validates the instance/version identifiers and installs into the managed per-user `instances/<id>` directory using the same streamed, temporary-file, size/hash-verified native installer used for Java runtimes.

This milestone is an installer foundation, not yet a complete Minecraft install flow: a caller still needs to fetch and verify the asset index, resolve inherited version metadata, persist the version JSON and libraries metadata, extract native archives safely, and connect the installed files to the launch config. No actual Minecraft client has been launched in CI. Android has no corresponding native installer yet.


## Verified metadata and asset-index preparation

The version selector can now prepare a complete vanilla instance file plan: it fetches the official version manifest and selected metadata, resolves `inheritsFrom` parents, downloads the asset index, verifies its SHA-1 before parsing, and combines client JAR, libraries, asset-index JSON and content-addressed asset objects. The desktop version page calls the dedicated game-files IPC installer and reports verified file count/bytes.

This remains a vanilla file-install foundation. The installed files have not yet been validated by launching a real game. Java runtime selection/provisioning is not automatically chained, native archive extraction and version JSON persistence remain outstanding, loader installers are not implemented, and Android has no native host. The desktop packages still need real Windows/Linux end-to-end gameplay testing.


## Native archive extraction and version metadata milestone

The desktop host now derives platform-specific native classifier archives from resolved Mojang metadata, respects Mojang OS/architecture rules, and extracts only regular ZIP files (stored or deflated). The extractor rejects traversal, absolute paths, backslash paths, duplicate entries, symlinks/special files, encrypted/multi-disk/ZIP64 archives, malformed central directories, and entries that fail size/CRC checks. Mojang META-INF exclusions are applied before extraction.

The Electron IPC surface exposes only two additional operations: extract native libraries into an instance/version-scoped directory, and atomically save the resolved version JSON beside the client JAR. Metadata identifiers and payload size are bounded; symlinked metadata directories are rejected. The version install UI now invokes download, native extraction and metadata persistence in sequence.

This is still an installation foundation, not proof of playable Minecraft. Runtime selection/provisioning is not yet chained into the UI, launch configuration is not yet assembled from the installed instance, process output is not connected to the UI, loader installers are absent, Android native support is absent, and real Windows/Linux game launch testing remains outstanding. CI tests use generated ZIP fixtures and temporary files rather than actual Mojang libraries or a real game session.


## Automatic Java runtime provisioning milestone

The version install flow now reads Mojang's platform-specific Java runtime manifest, selects the runtime component declared by resolved Minecraft metadata, verifies the runtime file manifest SHA-1, downloads each runtime file with exact size and SHA-1 checks, and installs files through the desktop host with executable permissions. The installed Java executable path is saved locally per Minecraft version for the upcoming launch integration.

The runtime manifest request validates HTTPS redirects. CI tests cover platform URL selection, insecure redirects, component/version selection, manifest hashing, file metadata and verified download behavior.

Limitations: legacy versions without a Mojang-declared runtime (including older Java 8-era releases) still need a separate Java 8 strategy. Java runtime installation is wired into the desktop version install flow, but the process manager is not yet connected to a complete game launch configuration. Microsoft authentication, loader installation, Android native runtime support and real end-to-end gameplay remain outstanding.


## Desktop offline launch wiring milestone

The desktop preload now exposes a narrowly scoped launch-context request. The Electron main process validates instance/version/profile identifiers, reads the saved resolved version metadata, confirms the client JAR exists, returns only the managed instance paths, and derives the standard deterministic offline UUID from `OfflinePlayer:<name>`. The Play action now assembles a shell-free Java argument vector from the saved metadata and provisioned runtime, then starts it through the native process manager. The host reports launch capability only through this explicit process path.

Limitations: this is the first offline launch wiring pass and has not yet been verified against a real installed Minecraft session. It supports only the current offline profile flow; Microsoft and Ely.by authentication are not implemented, online-mode servers are not supported by offline profiles, and legacy versions still need a Java 8 provisioning strategy. Loader installation, full game log streaming/UI, crash diagnostics, and real Windows/Linux gameplay tests remain outstanding. A successful CI build is not proof of a successful game launch.


## Fabric Maven integrity resolution (in progress)

The Fabric metadata foundation now resolves the official loader profile and validates its game-version inheritance, client main class, Maven coordinates and HTTPS artifact locations. A follow-up integrity resolver obtains each Maven artifact's conventional `.sha1` sidecar and exact byte length via HEAD, rejects cross-origin redirects, and fails closed if either value is missing or malformed. Only hydrated entries can produce the existing native verified-download plan.

This is not yet a Fabric installation or launch milestone. Verified Fabric dependencies are merged into the Minecraft instance install plan and Fabric metadata is persisted. The Play flow now accepts Fabric only when the saved instance metadata contains Fabric's client main class. Legacy vanilla arguments are retained when Fabric contributes modern arguments. Real desktop gameplay and loader-specific native/runtime behavior still require end-to-end validation. CI tests use mocked repository responses; a real Fabric profile and game session still need end-to-end verification.


## Fabric metadata-to-install-plan integration (in progress)

A verified Fabric profile can now be merged into resolved Mojang metadata before the normal instance install plan is built. Fabric libraries are converted to the same artifact metadata shape used by Mojang libraries, including exact Maven SHA-1 and byte-size values; Fabric's client main class and game/JVM arguments are merged into the saved launch metadata. The existing file-plan validator then checks HTTPS URLs, hashes, sizes, duplicate destinations and safe paths for the combined plan.

The desktop install UI now offers Fabric alongside Vanilla. It selects the newest compatible Fabric loader returned by the official metadata API, fetches its launcher profile, resolves Maven artifact SHA-1 sidecars and exact HEAD content lengths, then passes the verified profile into the shared Minecraft install-plan pipeline. Installation remains subject to green CI and real-device end-to-end testing; native installation/launch, Fabric version metadata edge cases, and loader-specific native/runtime behavior still need validation. Forge, NeoForge, Quilt and OptiFine remain unimplemented.


## Quilt desktop installation and launch integration

The desktop version installer now offers Quilt alongside Vanilla and Fabric. It fetches the selected game's official Quilt loader list and profile, resolves every Quilt Maven library using exact content length and SHA-1 sidecars, then merges the verified loader main class, libraries and launch arguments into the normal Mojang install plan. The shared native pipeline downloads and verifies files, extracts Minecraft natives, persists the merged metadata and provisions the declared Java runtime. The Play selector recognizes Quilt metadata and refuses mismatched loader selections. Quilt also has its own Modrinth compatibility filter and performance presets.

CI/unit tests cover official metadata filtering, profile validation, redirect rejection, Maven path construction, checksum/size enforcement, install-plan merging, and shell-free Quilt launch-argument construction. This is not yet proof of real gameplay: a real Quilt profile still needs Windows/Linux end-to-end installation and launch testing, including versions with different Quilt library/argument shapes. Quilt does not make Forge processor execution, NeoForge, Microsoft/Ely.by authentication, OptiFine installation, or Android support complete.

## Version-specific FPS engine milestone

The Performance page queries Modrinth for every curated recommendation against the exact selected Minecraft version and loader. The catalogue includes Sodium, Lithium, FerriteCore, ImmediatelyFast, Entity Culling, ModernFix, More Culling, Noisium, Krypton, Enhanced Block Entities, C2ME, Dynamic FPS, Embeddium and Clumps where relevant. Only exact API matches are selectable. The resolver recursively includes required Modrinth dependencies and rejects non-HTTPS files, unsafe filenames, missing SHA-512 hashes, missing exact byte sizes, duplicate filenames and unsupported loaders.

The desktop native host now downloads selected Modrinth files into the instance `mods/` directory after re-validating HTTPS URLs, exact byte counts and SHA-512 hashes. Downloads are staged first; installation refuses filename collisions and removes files placed during a failed commit. The UI asks for confirmation before installing. Mod removal/rollback across pre-existing files, real game compatibility testing and Android native support remain outstanding. Vanilla/OptiFine legacy support is separate; modern Fabric optimizers are never forced onto 1.8.9.


## Managed performance mod safety milestone

The desktop installer now records an ownership receipt for files VYRE successfully installs. The removal action checks the receipt and re-hashes each file before deleting it; user-added mods are never enumerated for deletion, and modified/replaced managed files are preserved and reported. The receipt is updated atomically after installs/removals. IPC exposes only an instance-ID-scoped removal operation through the trusted preload bridge.

The performance resolver now rejects unsafe filenames and Modrinth-declared incompatible project pairs in addition to exact game-version/loader checks, required dependency resolution, duplicate filename checks and SHA-512 metadata validation. CI uses temporary directories and mocked downloads; it does not establish real-world mod interoperability or actual gameplay. This ownership system applies to the desktop native host; Android support remains unimplemented.


## Loader-specific performance profiles

Added three selection presets to the Performance page: Balanced, Max FPS and Low Memory. The profile maps differ by loader: Fabric/Quilt use Sodium, while Forge/NeoForge use Embeddium; the preset does not force an incompatible renderer across loaders. A preset only selects projects already returned as exact matches for the chosen Minecraft version and loader. The normal dependency resolver, incompatibility checks, user confirmation, download size/hash verification and managed-mod ownership receipt still apply. These are curated starting points, not guaranteed FPS gains; users can adjust selections before installation. Vanilla/OptiFine and legacy versions are not covered by these loader profiles yet.
\n\n## Legacy Forge performance profile milestone\n\nThe performance selector now switches to a separate legacy Forge catalog for 1.8.9, 1.10.2, 1.11.2 and 1.12.2. It recommends FoamFix only, and the existing Modrinth resolver must still find an exact game-version/Forge release before it can be selected for installation. The legacy profile deliberately does not suggest Sodium, Lithium or Embeddium. BetterFPS/Patcher and other CurseForge-only legacy mods remain catalog/research candidates and are not installed by this Modrinth-only pipeline. Vanilla/OptiFine and other old loaders still need dedicated installer support.\n
## CurseForge legacy optimization install milestone

The Performance page now has a dedicated CurseForge search for the currently selected Minecraft version and loader. Search results are queried through the server-side Worker; users inspect individual files before installing. The client accepts only files that explicitly list the selected Minecraft version, provide a direct HTTPS download URL, exact byte length and CurseForge SHA-1 hash (hash algorithm 1). The desktop installer verifies the streamed byte count and SHA-1 before promotion into the managed instance mods directory. Managed-mod receipts now support SHA-1 and SHA-512 while preserving compatibility with existing schema-1 SHA-512 receipts; uninstall still removes only unchanged files owned by VYRE.

This does not guarantee a legacy mod itself is safe, compatible with other installed mods, or compatible with a particular Forge build. CurseForge's loader/version filters and file metadata are checked, but users should review each mod's project/file details. Files with unavailable download URLs or missing SHA-1/size metadata are deliberately not installable through this path. Microsoft-authenticated downloads and restricted files are not bypassed.


## OptiFine performance settings milestone

The Performance page now offers version-aware Balanced, Max FPS and Low Memory OptiFine presets. They write a bounded allowlist of OptiFine-only keys into `optionsof.txt` through a dedicated managed-instance IPC bridge, preserve unrelated settings, and reject symlinked option files. Vanilla `options.txt` is left untouched. The UI explicitly tells users to install the exact matching OptiFine release into the default VYRE instance first; applying a profile does not install OptiFine or create OptiFine launch metadata. Installer JAR automation remains intentionally disabled until a safe, verifiable import/install path is implemented.



## Forge official release and installer integrity foundation

VYRE now reads Forge's official promotions catalogue and returns recommended/latest installer builds for the exact selected Minecraft version. It constructs the corresponding official Forge Maven installer coordinate and resolves its SHA-1 sidecar plus exact byte size, rejecting malformed metadata, insecure URLs, cross-origin redirects, missing sizes and invalid checksums. This is a verified metadata/download-descriptor foundation only: the installer JAR is not yet imported, executed or translated into a launch profile. Forge installation and launch integration remain pending; no claim of playable Forge support is made.


## Forge installer-profile validation foundation

VYRE now validates the Forge install profile and associated version JSON against the selected Minecraft and Forge versions. It checks the expected Forge client main-class family, validates Maven coordinates and each library's HTTPS URL, safe relative artifact path, SHA-1 and exact byte size, and rejects duplicate library paths. Forge processor entries are parsed only as bounded descriptive metadata. They are explicitly marked non-executable: the launcher does not run installer-supplied commands. A separately sandboxed, allowlisted processor engine and end-to-end Forge install/launch integration are still required before Forge can be advertised as installable or playable.


## Forge metadata install-plan integration

The shared Minecraft installer can now accept a Forge profile only when its parser-validation marker, selected game version, version ID, inheritance target and library list all match. It resolves Forge metadata over the official Mojang parent metadata, preserving the client JAR, asset index, Java requirement and inherited launch arguments while adding Forge's main class, arguments and verified library artifacts to the normal instance-scoped download plan. Fabric and Forge profiles are mutually exclusive. Tests cover merged metadata, inherited client download, Forge library path/hash/size inclusion and rejection of unvalidated profiles.

This is not yet an end-user Forge install flow: the Forge installer JAR still needs safe ZIP entry reading, parsing of its embedded install_profile.json/version JSON, and a separately designed, tightly allowlisted processor engine. No installer-supplied processor command is executed. Forge remains unavailable in the UI until those pieces and launch compatibility checks are complete.


## Forge processor dependency catalogue (in progress)

The Forge installer-profile parser now keeps installer tool libraries separate from game/runtime libraries. Entries with complete HTTPS artifact URL, SHA-1, exact size and safe relative path become verified processor-library descriptors; coordinate-only entries are reported as unresolved rather than guessed or downloaded from a fabricated Maven URL. The processor artifact resolver combines the verified game-library and installer-tool catalogues when matching processor JAR/classpath coordinates.

This remains a metadata and download-planning milestone only. Missing tool artifacts still block resolution, no installer-supplied processor command is executed, and Forge installation/launch is not yet complete. A future executor needs a deliberately constrained, auditable allowlist and must not run arbitrary installer arguments.


The processor artifact pipeline now also resolves installer-declared coordinate-only tool libraries from the canonical `maven.minecraftforge.net` layout. It obtains exact byte size and SHA-1 sidecars, rejects cross-origin redirects, and feeds only verified descriptors into the processor dependency matcher. Coordinates not declared by the installer remain unresolved; no arbitrary repository URL or command is inferred. This still prepares downloads only and does not execute Forge processors.


## Forge installer download and metadata inspection milestone

The Versions page now lists official Forge builds for the selected Minecraft version and can download the selected installer JAR only after resolving its official Maven SHA-1 and exact content length. The installer is saved inside the selected managed instance. A narrow desktop IPC operation inspects only `install_profile.json` and `version.json` from the JAR using the hardened ZIP reader's explicit-entry allowlist; it does not execute embedded processors. Parsed metadata is validated against the selected game/Forge build, then the client processor dependency plan is built and its declared tool dependencies are resolved against official Forge Maven with size/SHA-1 checks.

This is still a preparation/inspection milestone, not a playable Forge installation. Forge game libraries are not yet installed by this inspection action, installer processors are not executed, and the UI explicitly reports that the Forge profile is not playable. A constrained processor implementation and end-to-end Forge launch validation remain pending.

### Forge processor dependency downloads
- The Forge installer inspection flow now converts its verified processor tool catalogue into an instance-scoped native file plan rooted under `libraries/`.
- The desktop native installer downloads those tool JARs only after HTTPS, exact byte size, SHA-1, path and duplicate checks; it never executes the processor commands.
- Remaining: download/install the complete Forge game library set, safely implement required processor operations, persist final Forge metadata, provision Java, and test actual Forge launch. Forge remains unavailable as a playable profile until those steps are complete.


## Forge game library downloads

The Forge inspection action now converts every validated game/runtime library artifact into an instance-scoped download plan under `libraries/`. The native host rechecks HTTPS, exact byte size, SHA-1 and safe paths before download. Identical destination entries are deduplicated; conflicting artifacts fail closed. Processor tool dependencies remain a separate download set, and no installer-supplied processor is executed. Forge is not yet playable: processor operations, final metadata persistence and end-to-end launch validation remain outstanding.


## Forge base game preparation pipeline (in progress)

The Forge inspection action now chains the verified Forge processor-tool downloads with the shared Minecraft installation planner using the validated Forge version metadata. It prepares the full official client, asset index/objects, Mojang libraries and Forge libraries, then extracts platform native archives, saves the merged Forge version JSON and provisions the Java runtime selected by the merged metadata. This creates the managed files and launch metadata foundation in one flow.

Forge processors remain deliberately unexecuted. Some installer versions require processors to generate or transform files before the profile is launchable; therefore this milestone does not claim Forge gameplay is ready. A narrowly specified, audited processor-operation implementation and real Windows/Linux Forge launch testing remain required. CI validates code and package builds, not a real Forge game session.


## Forge processor preflight review

The Forge installer flow now performs a read-only preflight over each selected client processor. It reports the processor tool coordinate, any explicit task/operation flag, output targets and argument count. Every operation is marked blocked: this report is for review only and does not authorize or execute installer-provided code.

This closes an observability gap before designing an executor. It is not a sandbox and does not make any processor safe to run. Forge processor execution, generated-file verification, final launch metadata validation and real Windows/Linux launch testing remain pending.


## Forge processor output-path audit (in progress)

The read-only processor review now records classpath coordinates, declared input arguments and output targets. It recognizes output paths rooted at the managed instance placeholder and flags traversal or unresolved/absolute output locations for manual review. Inline task/output flags are also reported. This remains an inventory only: every processor stays blocked, no installer code is executed, and a recognized managed path is not proof that the processor is safe. An audited operation-specific executor and real Forge launch validation are still required.


## Forge generated-output verification foundation (in progress)

A native read-only verifier now checks declared processor output files under a managed instance. It rejects traversal, absolute paths, duplicate targets, symlinks, non-regular files and unexpected size bounds; missing outputs are reported explicitly. The verifier does not execute processors or establish that file contents are semantically correct. It is a post-operation validation primitive for a future audited executor, not evidence that Forge is playable.


## Forge generated-output verification foundation (in progress)

Added a read-only verifier for expected processor outputs. It checks that each declared output exists as a non-empty regular file inside the managed instance, rejects traversal and symlinked path components, detects duplicate declarations, and enforces configurable size bounds. This is a post-operation integrity check only: no processor is executed or authorized by this verifier. Operation-specific output expectations and a constrained executor remain pending.


## Forge processor path manifest (in progress)

Added a non-executable manifest builder that resolves processor tool/classpath Maven coordinates to managed `libraries/` paths and identifies declared `{ROOT}` input/output files. All resolved paths are constrained to the instance-relative namespace; traversal, absolute and malformed paths are rejected. Raw arguments are retained for future task-specific handlers. This is still planning metadata, not a processor executor or proof that inputs exist.


### Forge processor input verification
- The desktop host now inspects each processor tool JAR, classpath JAR and declared ROOT input under the managed instance directory.
- It rejects traversal, symbolic links, non-regular files and paths resolving outside the instance; reports observed file sizes and SHA-1 hashes.
- Output destinations are inspected separately and are never created or overwritten by this check.
- This is a local presence/integrity observation, not proof against a trusted expected checksum. Processor execution remains disabled; no installer-supplied code or command is run.


## Forge processor output destination preflight

The native read-only verifier now blocks readiness when a declared output directory does not exist or when the output file already exists. It reports each destination issue as `parent-missing` or `already-exists`, so a future processor handler cannot silently assume it may create directories or overwrite user data. Output paths remain constrained to the managed instance and symlink checks still apply. This is a preflight guard only: processors remain disabled, and no output is created or modified.

## Forge processor output verification bridge

The Electron main process now exposes a narrow, instance-scoped output verification operation for future audited Forge processor handlers. The renderer can submit at most 200 relative output paths; IPC validates the managed instance identifier and resolves the target only beneath that instance. The existing native verifier rejects traversal, absolute paths, duplicate entries, symlinks, non-regular files and unexpected file sizes, and reports missing outputs without creating or changing files. The preload exposes only this explicit method; no filesystem or process API is exposed to the renderer.

This is a post-operation verification building block only. No Forge processor is executed, no output is created by this operation, and file existence/size does not establish artifact correctness. A reviewed allowlisted processor handler, stronger artifact validation and real Forge installation/launch tests remain outstanding.


## Quilt loader metadata and install-plan milestone

The desktop install-plan core now has a separate Quilt metadata adapter using Quilt's official metadata service. It filters loader builds for the selected Minecraft version, validates the profile identity and Knot client main class, validates Maven coordinates and HTTPS origins, resolves missing artifact SHA-1 values from repository sidecars plus exact HEAD sizes, and merges only fully verified Quilt libraries and launch arguments into the resolved Mojang metadata. The shared installer rejects selecting Quilt alongside another loader.

This is service-layer integration only: the desktop UI does not yet expose Quilt selection or invoke this adapter, and no Quilt game has been launched. Quilt processor/installer workflows, real-world compatibility testing and Android support remain outstanding.


## NeoForge desktop installer and verified file preparation

VYRE now reads the official NeoForged Maven version catalogue, including the legacy Forge-named Maven artifact used by the NeoForge 1.20.1 line and the modern NeoForge artifact for 1.20.2+. It resolves the selected installer from the canonical Maven path, verifies its SHA-1 sidecar and exact content length, downloads it into the managed instance, and safely inspects only \`install_profile.json\` and \`version.json\`. The profile parser validates the selected Minecraft inheritance, supported client main class, Maven coordinates, official NeoForged artifact origin, SHA-1/size metadata and bounded processor descriptors.

The shared installer prepares the Mojang client/assets/libraries plus the NeoForge runtime libraries, extracts native archives, persists launch metadata and provisions the required Java runtime. The launcher records whether installer processors are required and blocks Play for those profiles until operation-specific processor handlers are implemented and audited. No installer-supplied processor command is executed. NeoForge performance presets and exact Modrinth loader filtering are already available, but real Windows/Linux installation and gameplay remain unverified. CI verifies mocked metadata, file planning, tests and package builds; it is not a real game session.


## Forge processor sandbox gate (in progress)

Added a fail-closed sandbox capability gate and tests. Linux checks whether bubblewrap is installed but deliberately does not treat its presence as proof of isolation; the complete mount policy, network namespace, writable-output allowlist and resource controls still need qualification. Windows remains blocked until a native AppContainer/restricted-token helper is available; Job Objects alone are not sufficient. Resource-limit validation is bounded for the future runner. The execution entry point always refuses to launch processors, so there is no unsafe unsandboxed fallback.

This milestone does not enable Forge processors or make Forge playable. Next work is the audited Linux bubblewrap policy and Windows native isolation helper, followed by installer-specific processor handlers and real install/launch validation.


## Forge processor task classification (in progress)

Added a diagnostic task catalogue for the documented InstallerTools task names (including MCP_DATA, mapping, extraction and bundler tasks). The preflight now identifies whether a processor uses the recognized InstallerTools artifact and a known task name, or whether it is unknown/untrusted. Recognition is explicitly not execution permission: all processors remain blocked until each operation has a separately audited implementation and the operating-system sandbox is qualified. No third-party processor JAR is launched by this change.


## Forge built-in directory task handlers (in progress)

Added VYRE-owned implementations for the documented InstallerTools `CREATE_DIR`, `CREATE_PARENTS`, and restricted `MCP_DATA` operations. The `CREATE_DIR` flag was verified against upstream source and corrected to `--target`. `MCP_DATA` reads `config.json`, resolves a dotted config key, and supports both a single selected ZIP file entry and a directory-valued key. Directory extraction is prefix-allowlisted and strips the source prefix to match InstallerTools output layout; unrelated archive entries are not extracted. Existing output paths are rejected rather than overwritten. The handlers accept only the official Forge/NeoForge InstallerTools coordinate family, require paths rooted at the managed `{ROOT}` instance, reject traversal/absolute paths and symlinked components, and do not launch Java or execute installer-supplied code. Tests cover nested directory creation, parent-only creation, exact-file extraction, directory-prefix extraction, unrelated-entry exclusion, output collision preservation, traversal and unrelated tool coordinates.

This is still a narrow handler milestone, not full Forge processor support. Mapping transforms, general archive extraction, bundler and all other operations remain blocked. These helpers are not yet wired into the Forge install pipeline; the OS sandbox gate remains fail-closed, and real Forge gameplay is not yet verified.


## Forge EXTRACT_FILES built-in handler (in progress)

Added a VYRE-owned implementation of the official InstallerTools `EXTRACT_FILES` operation. It accepts repeated `--from`/`--to` pairs, an instance-rooted archive, optional destinations that are preserved when already present, and executable-bit targets. Only explicitly named regular ZIP entries are extracted; output paths must remain under the managed instance, existing non-optional outputs are never overwritten, and newly promoted files are rolled back if a later step fails. Archive, entry, destination, and executable paths are checked for traversal and symlinks. Tests cover multi-file extraction, unrelated-entry exclusion, optional-file preservation, missing entries, mismatched pairs, traversal, symlinked parents and executable permissions.

The handler remains a narrow deterministic file operation. It does not execute InstallerTools or any third-party code, is not wired as permission to run arbitrary processor commands, and does not change the fail-closed OS sandbox gate. Forge/NeoForge gameplay is still not verified.


## Forge DOWNLOAD_MOJMAPS built-in handler (in progress)

Added a VYRE-owned implementation of the official InstallerTools `DOWNLOAD_MOJMAPS` operation. It resolves the exact Minecraft version from Mojang's version manifest, fetches that version's metadata from approved Mojang metadata hosts, and selects only the requested client/server mappings descriptor. The mappings download is restricted to approved Mojang download hosts and must match the metadata's exact byte size and SHA-1 before it is promoted into the managed instance. Output paths remain rooted under the instance, existing outputs are never overwritten, and promotion uses an atomic no-overwrite file link. Tests cover valid client mappings, missing versions, invalid side, untrusted mapping origins, incorrect hashes/sizes and output collision preservation.

This is a deterministic metadata/download operation and does not execute InstallerTools or third-party code. It is not yet wired into an end-to-end Forge processor scheduler; the OS sandbox remains fail-closed, and Forge/NeoForge gameplay is still not verified.


## Forge BUNDLER_EXTRACT built-in handler (in progress)

Added a restricted VYRE-owned implementation of the upstream InstallerTools BUNDLER_EXTRACT --jar-only operation. It validates the managed input bundle, requires Bundler-Format 1.0, parses and validates META-INF/versions.list, selects exactly one declared version JAR, extracts only that ZIP entry, and verifies its SHA-256 against the bundle index before no-overwrite promotion. An identical already-installed output is accepted only after re-hashing it. Unsupported --all and --libraries modes remain explicitly rejected. Tests cover successful extraction, exact-entry isolation, repeat verification, invalid format/hash/path, missing payload and existing-output preservation.

This handles only the deterministic main-JAR extraction path; it does not enable general third-party processor execution or remove the fail-closed OS sandbox. Remaining Forge mapping transformations and other InstallerTools operations still require a properly qualified sandbox or additional narrowly audited built-ins. No real Forge/NeoForge gameplay has been verified.
