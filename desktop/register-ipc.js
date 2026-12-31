import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, access } from 'node:fs/promises';
import { createMinecraftProcessManager } from './native-process-manager.js';
import { installVerifiedNativeFiles, resolveJavaExecutable } from './native-file-installer.js';
import { extractNativeArchive } from './native-archive.js';
import { inspectForgeInstallerArchive } from './forge-installer-inspector.js';
import { inspectNeoForgeInstallerArchive } from './neoforge-installer-inspector.js';
import { verifyForgeProcessorInputs } from './forge-processor-input-verifier.js';
import { verifyForgeProcessorOutputs } from './forge-output-verifier.js';
import { saveMinecraftVersionMetadata } from './instance-metadata.js';
import { installPerformanceMods, uninstallManagedPerformanceMods, listInstalledContent, setManagedModEnabled } from './native-mod-installer.js';
import { importLocalContent } from './native-content-importer.js';
import { inspectModrinthModpack, installModrinthModpack } from './native-modpack-installer.js';
import { applyVanillaPerformanceProfile, applyOptiFinePerformanceProfile } from './native-options.js';

export const VYRE_IPC_CHANNELS = Object.freeze({
  capabilities: 'vyre:capabilities',
  getLaunchContext: 'vyre:launch:context',
  start: 'vyre:process:start',
  stop: 'vyre:process:stop',
  status: 'vyre:process:status',
  installJavaRuntime: 'vyre:runtime:install',
  installGameFiles: 'vyre:game-files:install',
  extractNatives: 'vyre:natives:extract',
  inspectForgeInstaller: 'vyre:forge:inspect-installer',
  inspectNeoForgeInstaller: 'vyre:neoforge:inspect-installer',
  verifyForgeProcessorInputs: 'vyre:forge:verify-inputs',
  verifyForgeProcessorOutputs: 'vyre:forge:verify-outputs',
  saveVersionMetadata: 'vyre:version:save',
  inspectModrinthModpack: 'vyre:modpack:inspect',
  installModrinthModpack: 'vyre:modpack:install',
  installPerformanceMods: 'vyre:performance:install',
  uninstallPerformanceMods: 'vyre:performance:uninstall',
  listInstalledContent: 'vyre:content:list',
  setModEnabled: 'vyre:content:toggle-mod',
  importLocalContent: 'vyre:content:import-local',
  applyVanillaPerformance: 'vyre:performance:vanilla',
  applyOptiFinePerformance: 'vyre:performance:optifine'
});

function isTrustedRenderer(event, appUrl) {
  const frameUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
  if (appUrl.startsWith('file:')) {
    try {
      return new URL(frameUrl).pathname === new URL(appUrl).pathname;
    } catch {
      return false;
    }
  }
  try {
    const expected = new URL(appUrl);
    const actual = new URL(frameUrl);
    return actual.origin === expected.origin;
  } catch {
    return false;
  }
}

function validateRuntimeRequest(payload) {
  const plan = payload?.runtimePlan;
  if (!plan || typeof plan.component !== 'string' || !/^java-runtime-[a-z]+$/.test(plan.component) ||
      typeof plan.version !== 'string' || !/^(?!\.{1,2}$)[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(plan.version) ||
      !Number.isInteger(plan.majorVersion) || plan.majorVersion < 8 || plan.majorVersion > 99 ||
      !Array.isArray(payload.files) || payload.files.length === 0 || payload.files.length > 20000) {
    throw new Error('Invalid Java runtime installation request');
  }
  return plan;
}

/** Register the narrow Electron IPC surface. The renderer never receives Node APIs. */
export function registerVyreIpc({
  ipcMain, appUrl, processManager = createMinecraftProcessManager(),
  platform = process.platform, architecture = process.arch, userDataPath, inspectForgeArchive = inspectForgeInstallerArchive, installRuntimeFiles = installVerifiedNativeFiles,
  installGameFiles = installVerifiedNativeFiles, extractArchive = extractNativeArchive, verifyForgeInputs = verifyForgeProcessorInputs,
  listContent = listInstalledContent, toggleMod = setManagedModEnabled,
  verifyForgeOutputs = verifyForgeProcessorOutputs,
  saveVersion = saveMinecraftVersionMetadata, installMods = installPerformanceMods, uninstallMods = uninstallManagedPerformanceMods, applyVanillaOptions = applyVanillaPerformanceProfile, applyOptiFineOptions = applyOptiFinePerformanceProfile
}) {
  if (!ipcMain?.handle || typeof appUrl !== 'string' || !appUrl) {
    throw new Error('Electron IPC, trusted app URL and app origin are required');
  }
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const handlers = new Map();
  const handle = (channel, callback) => {
    const guarded = (event, payload) => {
      if (!isTrustedRenderer(event, appUrl)) throw new Error('Untrusted renderer is not allowed to access the VYRE native bridge');
      return callback(payload);
    };
    ipcMain.handle(channel, guarded);
    handlers.set(channel, guarded);
  };

  handle(VYRE_IPC_CHANNELS.capabilities, () => ({
    available: true, platform, architecture, install: false, launch: true, update: false,
    javaRuntime: true, gameFiles: true, processManagement: true
  }));
  handle(VYRE_IPC_CHANNELS.getLaunchContext, async payload => {
    const instanceId = payload?.instanceId;
    const versionId = payload?.versionId;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof versionId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(versionId) ||
        versionId === '.' || versionId === '..' ||
        typeof payload.playerName !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(payload.playerName)) {
      throw new Error('Invalid Minecraft launch context request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    const versionDirectory = pathApi.join(instanceDirectory, 'versions', versionId);
    const metadataPath = pathApi.join(versionDirectory, versionId + '.json');
    const clientJar = pathApi.join(versionDirectory, versionId + '.jar');
    const librariesDirectory = pathApi.join(instanceDirectory, 'libraries');
    const assetsDirectory = pathApi.join(instanceDirectory, 'assets');
    const nativesDirectory = pathApi.join(instanceDirectory, 'natives', versionId);
    const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
    if (metadata?.id !== versionId || typeof metadata.mainClass !== 'string') {
      throw new Error('Saved Minecraft version metadata is invalid');
    }
    await access(clientJar);
    const offlineUuidBytes = createHash('md5').update('OfflinePlayer:' + String(payload.playerName || ''), 'utf8').digest();
    offlineUuidBytes[6] = (offlineUuidBytes[6] & 0x0f) | 0x30;
    offlineUuidBytes[8] = (offlineUuidBytes[8] & 0x3f) | 0x80;
    const hex = offlineUuidBytes.toString('hex');
    const uuid = hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
    return { metadata, instanceId, versionId, gameDirectory: instanceDirectory, assetsDirectory, nativesDirectory, clientJar, librariesDirectory, cwd: instanceDirectory, uuid };
  });
  handle(VYRE_IPC_CHANNELS.start, async request => {
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof request?.executable !== 'string' || typeof request?.cwd !== 'string') {
      throw new Error('Invalid managed Minecraft process request');
    }
    const runtimeRoot = pathApi.join(userDataPath, 'runtimes');
    const instancesRoot = pathApi.join(userDataPath, 'instances');
    const isWithin = (root, target) => {
      const resolvedRoot = pathApi.resolve(root);
      const resolvedTarget = pathApi.resolve(target);
      return resolvedTarget.startsWith(resolvedRoot + pathApi.sep);
    };
    const runtimeAllowed = isWithin(runtimeRoot, request.executable);
    const instanceAllowed = isWithin(instancesRoot, request.cwd);
    if (!runtimeAllowed || !instanceAllowed) {
      throw new Error('Minecraft may launch only from a VYRE-managed Java runtime and instance directory; path rejected: runtime=' + runtimeAllowed + ', instance=' + instanceAllowed +
        ', runtimeRoot=' + runtimeRoot + ', executable=' + request.executable +
        ', instancesRoot=' + instancesRoot + ', cwd=' + request.cwd);
    }
    return processManager.start(request);
  });
  handle(VYRE_IPC_CHANNELS.stop, payload => processManager.stop(payload?.processId));
  handle(VYRE_IPC_CHANNELS.status, payload => processManager.status(payload?.processId));
  handle(VYRE_IPC_CHANNELS.installJavaRuntime, async payload => {
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath)) {
      throw new Error('VYRE user data directory is unavailable');
    }
    const plan = validateRuntimeRequest(payload);
    const runtimeDirectory = pathApi.join(userDataPath, 'runtimes', plan.component, plan.version);
    const result = await installRuntimeFiles({ rootDirectory: runtimeDirectory, files: payload.files });
    return {
      ...result,
      component: plan.component,
      majorVersion: plan.majorVersion,
      javaExecutable: resolveJavaExecutable(runtimeDirectory, platform)
    };
  });


  handle(VYRE_IPC_CHANNELS.installGameFiles, async payload => {
    const instanceId = payload?.instanceId;
    const gameVersion = payload?.gameVersion;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof gameVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(gameVersion) ||
        !Array.isArray(payload.files) || payload.files.length === 0 || payload.files.length > 100000 ||
        payload.files.some(file => file?.type !== 'file')) {
      throw new Error('Invalid Minecraft game files installation request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    const result = await installGameFiles({ rootDirectory: instanceDirectory, files: payload.files });
    return { ...result, instanceId, gameVersion, rootDirectory: instanceDirectory };
  });


  handle(VYRE_IPC_CHANNELS.inspectModrinthModpack, async payload => {
    const instanceId = payload?.instanceId;
    const archiveFilename = payload?.archiveFilename;
    const expectedSha512 = payload?.expectedSha512;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || typeof archiveFilename !== 'string' ||
        pathApi.basename(archiveFilename) !== archiveFilename || !archiveFilename.toLowerCase().endsWith('.mrpack') ||
        typeof expectedSha512 !== 'string' || !/^[a-f0-9]{128}$/i.test(expectedSha512)) {
      throw new Error('Invalid Modrinth modpack inspection request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return inspectModrinthModpack({ instanceDirectory, archiveFilename, expectedSha512 });
  });

  handle(VYRE_IPC_CHANNELS.installModrinthModpack, async payload => {
    const instanceId = payload?.instanceId;
    const archiveFilename = payload?.archiveFilename;
    const expectedGameVersion = payload?.expectedGameVersion;
    const expectedSha512 = payload?.expectedSha512;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || typeof archiveFilename !== 'string' ||
        pathApi.basename(archiveFilename) !== archiveFilename || !archiveFilename.toLowerCase().endsWith('.mrpack') ||
        typeof expectedGameVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(expectedGameVersion) ||
        typeof expectedSha512 !== 'string' || !/^[a-f0-9]{128}$/i.test(expectedSha512)) {
      throw new Error('Invalid Modrinth modpack installation request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return installModrinthModpack({
      instanceDirectory, archiveFilename, expectedGameVersion, expectedSha512, installFiles: installGameFiles
    });
  });

  handle(VYRE_IPC_CHANNELS.installPerformanceMods, async payload => {
    const instanceId = payload?.instanceId;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || !Array.isArray(payload.files) ||
        payload.files.length === 0 || payload.files.length > 100 ||
        !['mods','resourcepacks','shaderpacks','modpacks'].includes(payload.targetDirectory || 'mods')) {
      throw new Error('Invalid performance mod installation request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return installMods({ instanceDirectory, files: payload.files, targetDirectory: payload.targetDirectory || 'mods' });
  });

  handle(VYRE_IPC_CHANNELS.uninstallPerformanceMods, async payload => {
    const instanceId = payload?.instanceId;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..') {
      throw new Error('Invalid managed performance mod removal request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return uninstallMods({ instanceDirectory, targetDirectory: payload.targetDirectory || 'mods' });
  });

  handle(VYRE_IPC_CHANNELS.listInstalledContent, async payload => {
    const instanceId = payload?.instanceId, targetDirectory = payload?.targetDirectory || 'mods';
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        !['mods','resourcepacks','shaderpacks','modpacks'].includes(targetDirectory)) {
      throw new Error('Invalid installed content listing request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return listContent({ instanceDirectory, targetDirectory });
  });

  handle(VYRE_IPC_CHANNELS.setModEnabled, async payload => {
    const instanceId = payload?.instanceId, filename = payload?.filename, enabled = payload?.enabled;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof filename !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+() -]{0,180}\.jar(?:\.disabled)?$/i.test(filename) || typeof enabled !== 'boolean') {
      throw new Error('Invalid mod toggle request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return toggleMod({ instanceDirectory, filename, enabled });
  });

  handle(VYRE_IPC_CHANNELS.importLocalContent, async payload => {
    const instanceId = payload?.instanceId;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..') throw new Error('Invalid local content import instance');
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return importLocalContent({ instanceDirectory, targetDirectory: payload.targetDirectory, files: payload.files });
  });

  handle(VYRE_IPC_CHANNELS.applyVanillaPerformance, async payload => {
    const instanceId = payload?.instanceId;
    const settings = payload?.settings;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || !settings || typeof settings !== 'object' ||
        Array.isArray(settings)) {
      throw new Error('Invalid Vanilla performance profile request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return applyVanillaOptions({ instanceDirectory, settings });
  });

  handle(VYRE_IPC_CHANNELS.applyOptiFinePerformance, async payload => {
    const instanceId = payload?.instanceId;
    const settings = payload?.settings;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || !settings || typeof settings !== 'object' ||
        Array.isArray(settings)) {
      throw new Error('Invalid OptiFine performance profile request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return applyOptiFineOptions({ instanceDirectory, settings });
  });

  handle(VYRE_IPC_CHANNELS.extractNatives, async payload => {
    const instanceId = payload?.instanceId;
    const versionId = payload?.versionId;
    const archives = payload?.archives;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof versionId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(versionId) ||
        versionId === '.' || versionId === '..' ||
        !Array.isArray(archives) || archives.length > 2000 ||
        archives.some(item => typeof item?.path !== 'string' || item.path.startsWith('/') ||
          item.path.includes('\\') || item.path.split('/').some(part => !part || part === '.' || part === '..') ||
          !Array.isArray(item.excludes || []) || (item.excludes || []).some(value => typeof value !== 'string'))) {
      throw new Error('Invalid Minecraft native extraction request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    const outputDirectory = pathApi.join(instanceDirectory, 'natives', versionId);
    const results = [];
    for (const archive of archives) {
      const archivePath = pathApi.join(instanceDirectory, ...archive.path.split('/'));
      results.push(await extractArchive({ archivePath, outputDirectory, excludes: archive.excludes || [] }));
    }
    return { instanceId, versionId, outputDirectory, archives: results.length, extracted: results.reduce((sum, item) => sum + item.extracted, 0) };
  });

  handle(VYRE_IPC_CHANNELS.inspectForgeInstaller, async payload => {
    const instanceId = payload?.instanceId;
    const gameVersion = payload?.gameVersion;
    const forgeVersion = payload?.forgeVersion;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' ||
        typeof gameVersion !== 'string' || !/^1\.\d+(?:\.\d+)?$/.test(gameVersion) ||
        typeof forgeVersion !== 'string' || !/^[0-9][0-9A-Za-z.+_-]{0,79}$/.test(forgeVersion)) {
      throw new Error('Invalid Forge installer inspection request');
    }
    const archivePath = pathApi.join(
      userDataPath, 'instances', instanceId, 'forge-installers',
      'forge-' + gameVersion + '-' + forgeVersion + '-installer.jar'
    );
    return inspectForgeArchive({ archivePath });
  });

  handle(VYRE_IPC_CHANNELS.inspectNeoForgeInstaller, async payload => {
    const instanceId=payload?.instanceId,gameVersion=payload?.gameVersion,neoForgeVersion=payload?.neoForgeVersion;
    if(typeof userDataPath!=='string'||!pathApi.isAbsolute(userDataPath)||typeof instanceId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId)||instanceId==='.'||instanceId==='..'||typeof gameVersion!=='string'||!/^1\\.\\d+(?:\\.\\d+)?$/.test(gameVersion)||typeof neoForgeVersion!=='string'||!/^[0-9][0-9A-Za-z.+_-]{0,99}$/.test(neoForgeVersion))throw new Error('Invalid NeoForge installer inspection request');
    const artifact=gameVersion==='1.20.1'?'forge':'neoforge';
    const archivePath=pathApi.join(userDataPath,'instances',instanceId,'neoforge-installers',artifact+'-'+neoForgeVersion+'-installer.jar');
    return inspectNeoForgeInstallerArchive({archivePath});
  });

  handle(VYRE_IPC_CHANNELS.verifyForgeProcessorInputs, async payload => {
    const instanceId = payload?.instanceId;
    const manifest = payload?.manifest;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || manifest?.instanceId !== instanceId ||
        manifest?.executable !== false || !Array.isArray(manifest.steps) || manifest.steps.length > 200) {
      throw new Error('Invalid Forge processor input verification request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return verifyForgeInputs({ instanceDirectory, manifest });
  });

  handle(VYRE_IPC_CHANNELS.verifyForgeProcessorOutputs, async payload => {
    const instanceId = payload?.instanceId;
    const outputs = payload?.outputs;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..' || !Array.isArray(outputs) || outputs.length > 200 ||
        outputs.some(output => typeof output !== 'string')) {
      throw new Error('Invalid Forge processor output verification request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return verifyForgeOutputs({ instanceDirectory, outputs });
  });

  handle(VYRE_IPC_CHANNELS.saveVersionMetadata, async payload => {
    const instanceId = payload?.instanceId;
    const versionId = payload?.versionId;
    if (typeof userDataPath !== 'string' || !pathApi.isAbsolute(userDataPath) ||
        typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
        instanceId === '.' || instanceId === '..') {
      throw new Error('Invalid Minecraft metadata save request');
    }
    const instanceDirectory = pathApi.join(userDataPath, 'instances', instanceId);
    return saveVersion({ instanceDirectory, versionId, metadata: payload.metadata });
  });

  return () => {
    for (const channel of handlers.keys()) ipcMain.removeHandler?.(channel);
    handlers.clear();
  };
}
