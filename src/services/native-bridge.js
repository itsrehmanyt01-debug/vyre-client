/**
 * Contract for the future Android / Windows / Linux native host.
 * Native hosts must validate paths, verify hashes, extract archives safely,
 * preserve user data and request OS approval where required.
 */
export function getNativeBridge() {
  if (typeof window === 'undefined') return null;
  const bridge = window.vyreNative;
  if (!bridge || typeof bridge !== 'object') return null;
  return bridge;
}

export async function getNativeCapabilities() {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getCapabilities !== 'function') {
    return { available: false, platform: 'browser', install: false, launch: false, update: false, javaRuntime: false, gameFiles: false, processManagement: false };
  }
  const capabilities = await bridge.getCapabilities();
  return {
    available: true,
    update: typeof bridge.checkForUpdates === 'function' && typeof bridge.downloadAndInstallUpdate === 'function',
    javaRuntime: typeof bridge.installJavaRuntime === 'function',
    gameFiles: typeof bridge.installGameFiles === 'function',
    processManagement: typeof bridge.startMinecraftProcess === 'function' && typeof bridge.stopMinecraftProcess === 'function' && typeof bridge.getMinecraftProcessStatus === 'function',
    ...capabilities
  };
}

export async function installJavaRuntimeWithNativeHost(runtimePlan, files) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installJavaRuntime !== 'function') {
    throw new Error('Native Java runtime installer is not connected. A native VYRE app build is required.');
  }
  if (!runtimePlan?.component || !Array.isArray(files) || files.length === 0) {
    throw new Error('A valid Java runtime plan and file list are required');
  }
  return bridge.installJavaRuntime({ runtimePlan, files });
}

export async function installWithNativeHost(plan) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installMinecraft !== 'function') {
    throw new Error('Native installer is not connected. Open VYRE in its Android, Windows or Linux app build.');
  }
  return bridge.installMinecraft(plan);
}

export function onMinecraftProcessEvent(callback) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.onMinecraftProcessEvent !== 'function') return () => {};
  return bridge.onMinecraftProcessEvent(callback);
}

export async function getMinecraftLaunchContext(instanceId, versionId, playerName) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getMinecraftLaunchContext !== 'function') {
    throw new Error('Minecraft launch context is available only in the native desktop build.');
  }
  return bridge.getMinecraftLaunchContext({ instanceId, versionId, playerName });
}

export async function launchWithNativeHost(launchConfig, options = {}) {
  return startMinecraftProcess(launchConfig, options);
}

export async function checkNativeUpdate({ manifestUrl, currentVersion }) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.checkForUpdates !== 'function') {
    throw new Error('Automatic update checks need the native VYRE app. This browser preview cannot update installed apps.');
  }
  return bridge.checkForUpdates({ manifestUrl, currentVersion });
}

export async function installNativeUpdate({ manifest, platform }) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.downloadAndInstallUpdate !== 'function') {
    throw new Error('The native update installer is not connected in this build.');
  }
  return bridge.downloadAndInstallUpdate({ manifest, platform });
}


import { createNativeProcessRequest, validateNativeProcessId } from './native-process.js';
import { fetchJavaRuntimeFilesManifest } from './java-runtime.js';

/** Start Minecraft through the native host without invoking a shell. */
export async function startMinecraftProcess(launchConfig, options = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.startMinecraftProcess !== 'function') {
    throw new Error('Native Minecraft process manager is not connected. A platform VYRE app build is required.');
  }
  const request = createNativeProcessRequest(launchConfig, options);
  const result = await bridge.startMinecraftProcess(request);
  if (!result || (typeof result.processId !== 'string' && !Number.isSafeInteger(result.processId))) {
    throw new Error('Native host returned an invalid Minecraft process handle');
  }
  return { ...result, processId: validateNativeProcessId(result.processId) };
}

export async function stopMinecraftProcess(processId) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.stopMinecraftProcess !== 'function') {
    throw new Error('Native Minecraft process termination is not connected in this build.');
  }
  return bridge.stopMinecraftProcess({ processId: validateNativeProcessId(processId) });
}

export async function getMinecraftProcessStatus(processId) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getMinecraftProcessStatus !== 'function') {
    throw new Error('Native Minecraft process status is not connected in this build.');
  }
  return bridge.getMinecraftProcessStatus({ processId: validateNativeProcessId(processId) });
}


/** Fetch and verify Mojang's runtime file manifest, then provision it in the native desktop host. */
export async function provisionJavaRuntime(runtimePlan, options = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installJavaRuntime !== 'function') {
    throw new Error('Native Java runtime installer is not connected. A native VYRE app build is required.');
  }
  const files = await fetchJavaRuntimeFilesManifest(runtimePlan, options);
  if (!files.length) throw new Error('The selected Java runtime manifest contains no installable files');
  const result = await installJavaRuntimeWithNativeHost(runtimePlan, files);
  return { ...result, filesPlanned: files.length };
}

/** Install verified client, library and asset files into a named desktop instance. */
export async function installGameFilesWithNativeHost(plan) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installGameFiles !== 'function') {
    throw new Error('Native game files installer is not connected. A supported VYRE desktop build is required.');
  }
  if (!plan || typeof plan.instanceId !== 'string' || typeof plan.gameVersion !== 'string' ||
      !Array.isArray(plan.files) || plan.files.length === 0) {
    throw new Error('A valid Minecraft game files plan is required');
  }
  return bridge.installGameFiles({
    instanceId: plan.instanceId,
    gameVersion: plan.gameVersion,
    files: plan.files
  });
}


/** Inspect the managed Forge installer archive without executing any embedded processor. */
export async function inspectNeoForgeInstallerWithNativeHost({instanceId,gameVersion,neoForgeVersion}={}) {
  const bridge=getNativeBridge();
  if(!bridge||typeof bridge.inspectNeoForgeInstaller!=='function')throw new Error('NeoForge installer inspection is available only in a supported VYRE desktop build.');
  if(typeof instanceId!=='string'||typeof gameVersion!=='string'||typeof neoForgeVersion!=='string')throw new Error('A valid instance and NeoForge version are required');
  return bridge.inspectNeoForgeInstaller({instanceId,gameVersion,neoForgeVersion});
}

export async function inspectForgeInstallerWithNativeHost({ instanceId, gameVersion, forgeVersion } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.inspectForgeInstaller !== 'function') {
    throw new Error('Forge installer inspection is available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof gameVersion !== 'string' || typeof forgeVersion !== 'string') {
    throw new Error('A valid instance and Forge version are required');
  }
  return bridge.inspectForgeInstaller({ instanceId, gameVersion, forgeVersion });
}

/** Extract native classifier archives into an isolated per-version directory. */
export async function extractNativeLibrariesWithNativeHost({ instanceId, versionId, archives } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.extractNativeLibraries !== 'function') {
    throw new Error('Native library extraction is not connected in this desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof versionId !== 'string' || !Array.isArray(archives)) {
    throw new Error('A valid instance, version and native archive list are required');
  }
  if (!archives.length) return { instanceId, versionId, archives: 0, extracted: 0 };
  return bridge.extractNativeLibraries({ instanceId, versionId, archives });
}

/** Save resolved version metadata beside the installed client JAR. */
export async function saveVersionMetadataWithNativeHost({ instanceId, versionId, metadata } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.saveMinecraftVersionMetadata !== 'function') {
    throw new Error('Version metadata persistence is not connected in this desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof versionId !== 'string' || metadata?.id !== versionId) {
    throw new Error('A matching instance and resolved Minecraft metadata are required');
  }
  return bridge.saveMinecraftVersionMetadata({ instanceId, versionId, metadata });
}


/** Install a pre-verified Modrinth performance plan into a managed instance. */
export async function installPerformanceModsWithNativeHost({ instanceId, files, targetDirectory = 'mods' } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installPerformanceMods !== 'function') {
    throw new Error('Native performance mod installer is available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !Array.isArray(files) || !files.length || !['mods','resourcepacks','shaderpacks','modpacks'].includes(targetDirectory)) {
    throw new Error('A valid instance and verified performance mod file list are required');
  }
  return bridge.installPerformanceMods({ instanceId, files, targetDirectory });
}


/** Import user-selected local files into a managed desktop instance. */
export async function importLocalContentWithNativeHost({ instanceId, targetDirectory, files } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.importLocalContent !== 'function') {
    throw new Error('Local file import is available only in the supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !['mods', 'resourcepacks', 'shaderpacks'].includes(targetDirectory) ||
      !Array.isArray(files) || !files.length || files.length > 20) {
    throw new Error('Choose valid local files and a supported content folder.');
  }
  return bridge.importLocalContent({ instanceId, targetDirectory, files });
}

/** Inspect a downloaded Modrinth .mrpack archive in the isolated native host. */
export async function inspectModrinthModpackWithNativeHost({ instanceId, archiveFilename, expectedSha512 } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.inspectModrinthModpack !== 'function') {
    throw new Error('Modrinth modpack import requires the native VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof archiveFilename !== 'string' ||
      archiveFilename !== archiveFilename.split(/[\\/]/).pop() || !archiveFilename.toLowerCase().endsWith('.mrpack') ||
      typeof expectedSha512 !== 'string' || !/^[a-f0-9]{128}$/i.test(expectedSha512)) {
    throw new Error('A valid managed instance and .mrpack filename are required');
  }
  return bridge.inspectModrinthModpack({ instanceId, archiveFilename, expectedSha512 });
}

export async function installModrinthModpackWithNativeHost({ instanceId, archiveFilename, expectedGameVersion, expectedSha512 } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installModrinthModpack !== 'function') {
    throw new Error('Modrinth modpack import requires the native VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof archiveFilename !== 'string' ||
      archiveFilename !== archiveFilename.split(/[\\/]/).pop() || !archiveFilename.toLowerCase().endsWith('.mrpack') ||
      typeof expectedGameVersion !== 'string' || typeof expectedSha512 !== 'string' || !/^[a-f0-9]{128}$/i.test(expectedSha512)) {
    throw new Error('A valid modpack import request is required');
  }
  return bridge.installModrinthModpack({ instanceId, archiveFilename, expectedGameVersion, expectedSha512 });
}

/** Inspect a downloaded CurseForge modpack ZIP and verify its SHA-1 before reading its manifest. */
export async function inspectCurseForgeModpackWithNativeHost({ instanceId, archiveFilename, expectedSha1 } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.inspectCurseForgeModpack !== 'function') {
    throw new Error('CurseForge modpack inspection requires the native VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || typeof archiveFilename !== 'string' ||
      archiveFilename !== archiveFilename.split(/[\\\\/]/).pop() || !archiveFilename.toLowerCase().endsWith('.zip') ||
      typeof expectedSha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(expectedSha1)) {
    throw new Error('A valid CurseForge ZIP filename and SHA-1 are required');
  }
  return bridge.inspectCurseForgeModpack({ instanceId, archiveFilename, expectedSha1 });
}

/** Install a single CurseForge file using the Android verified installer or desktop native host. */
export async function installCurseForgeFileWithNativeHost({ instanceId = 'default', file, targetDirectory = 'mods' } = {}) {
  if (!file || typeof file.filename !== 'string' || typeof file.url !== 'string' ||
      file.hashAlgorithm !== 'sha1' || !/^[a-f0-9]{40}$/i.test(file.hash || '') ||
      !Number.isSafeInteger(file.size) || file.size <= 0 ||
      !['mods', 'resourcepacks', 'shaderpacks'].includes(targetDirectory)) {
    throw new Error('A valid SHA-1 verified CurseForge file and destination are required');
  }
  if (typeof window !== 'undefined' && window.vyreAndroid &&
      typeof window.vyreAndroid.installCurseForgeFile === 'function') {
    const callbackId = 'curseforge-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
    return new Promise((resolve, reject) => {
      window.__vyreAndroidPending = window.__vyreAndroidPending || {};
      window.__vyreAndroidPending[callbackId] = { resolve, reject };
      window.__vyreAndroidResolve = (id, payload) => {
        const pending = window.__vyreAndroidPending?.[id];
        if (!pending) return;
        delete window.__vyreAndroidPending[id];
        if (payload?.success) {
          try { pending.resolve(JSON.parse(payload.value)); }
          catch (error) { pending.reject(error); }
        } else pending.reject(new Error(payload?.value || 'Android CurseForge installation failed'));
      };
      window.vyreAndroid.installCurseForgeFile(file.url, file.filename, file.hash, file.size, targetDirectory, callbackId);
    });
  }
  return installPerformanceModsWithNativeHost({ instanceId, files: [file], targetDirectory });
}

/** Remove only unchanged performance mods recorded in the native ownership receipt. */
export async function uninstallPerformanceModsWithNativeHost({instanceId,targetDirectory='mods'}={}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.uninstallPerformanceMods !== 'function') {
    throw new Error('Managed performance mod removal is available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !instanceId) throw new Error('A valid instance is required');
  return bridge.uninstallPerformanceMods({ instanceId, targetDirectory });
}


/** Apply a version-aware Vanilla options profile to a managed desktop instance. */
export async function applyVanillaPerformanceWithNativeHost({ instanceId, settings } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.applyVanillaPerformance !== 'function') {
    throw new Error('Vanilla performance settings are available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !instanceId || !settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('A valid instance and Vanilla settings profile are required');
  }
  return bridge.applyVanillaPerformance({ instanceId, settings });
}


/** Apply OptiFine-only optionsof.txt settings in a managed desktop instance. */
export async function applyOptiFinePerformanceWithNativeHost({ instanceId, settings } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.applyOptiFinePerformance !== 'function') {
    throw new Error('OptiFine performance settings are available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !instanceId || !settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('A valid instance and OptiFine settings profile are required');
  }
  return bridge.applyOptiFinePerformance({ instanceId, settings });
}


/** Verify declared Forge processor outputs in a managed instance without executing code. */
export async function verifyForgeProcessorOutputsWithNativeHost({ instanceId, outputs } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.verifyForgeProcessorOutputs !== 'function') {
    throw new Error('Forge processor output verification is available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || !instanceId || !Array.isArray(outputs) || outputs.length > 200 ||
      outputs.some(output => typeof output !== 'string')) {
    throw new Error('A managed instance and bounded Forge output list are required');
  }
  return bridge.verifyForgeProcessorOutputs({ instanceId, outputs });
}


/** Verify Forge processor inputs without executing installer-supplied code. */
export async function verifyForgeProcessorInputsWithNativeHost({ instanceId, manifest } = {}) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.verifyForgeProcessorInputs !== 'function') {
    throw new Error('Forge processor input verification is available only in a supported VYRE desktop build.');
  }
  if (typeof instanceId !== 'string' || manifest?.instanceId !== instanceId || manifest?.executable !== false) {
    throw new Error('A matching managed instance and non-executable Forge manifest are required');
  }
  return bridge.verifyForgeProcessorInputs({ instanceId, manifest });
}
