const FORGE_PROMOTIONS_URL = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge/';

function validateVersion(value, label) {
  if (typeof value !== 'string' || !/^1\.\d+(?:\.\d+)?$/.test(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

function validateForgeBuild(value) {
  if (typeof value !== 'string' || value.length > 80 || !/^[0-9][0-9A-Za-z.+_-]*$/.test(value)) {
    throw new Error('Invalid Forge build version');
  }
  return value;
}

function requireHttps(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`Invalid ${label} URL`); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`${label} URL must be HTTPS without credentials`);
  }
  return url;
}

async function requestJson(url, fetchImpl, signal, expectedOrigin) {
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Forge metadata request failed (${response.status})`);
  if (response.url && requireHttps(response.url, 'Forge metadata').origin !== expectedOrigin) {
    throw new Error('Forge metadata redirected to an unexpected origin');
  }
  return response.json();
}

/** Fetch Forge's official promotions catalogue and expose exact builds for a game version. */
export async function getForgeVersions(gameVersion, { fetchImpl = fetch, signal } = {}) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const promotions = await requestJson(
    FORGE_PROMOTIONS_URL, fetchImpl, signal, new URL(FORGE_PROMOTIONS_URL).origin
  );
  if (!promotions || typeof promotions.promos !== 'object' || Array.isArray(promotions.promos)) {
    throw new Error('Invalid Forge promotions catalogue');
  }
  const prefix = `${game}-`;
  const builds = Object.entries(promotions.promos)
    .filter(([key, value]) => key.startsWith(prefix) && (key.endsWith('-recommended') || key.endsWith('-latest')))
    .map(([key, value]) => ({
      gameVersion: game,
      forgeVersion: validateForgeBuild(value),
      channel: key.endsWith('-recommended') ? 'recommended' : 'latest'
    }))
    .sort((a, b) => (a.channel === b.channel ? 0 : a.channel === 'recommended' ? -1 : 1));
  const unique = new Map();
  for (const build of builds) {
    const existing = unique.get(build.forgeVersion);
    if (!existing || build.channel === 'recommended') unique.set(build.forgeVersion, build);
  }
  return [...unique.values()];
}

/** Construct the official Forge installer coordinate without downloading or executing it. */
export function createForgeInstallerDescriptor(gameVersion, forgeVersion) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const forge = validateForgeBuild(forgeVersion);
  const coordinate = `${game}-${forge}`;
  const filename = `forge-${coordinate}-installer.jar`;
  const url = new URL(`${coordinate}/${filename}`, FORGE_MAVEN).href;
  requireHttps(url, 'Forge installer');
  return {
    gameVersion: game,
    forgeVersion: forge,
    coordinate,
    filename,
    url,
    sha1Url: `${url}.sha1`,
    source: 'official-forge-maven'
  };
}

/**
 * Resolve the official Maven SHA-1 sidecar and exact installer byte size.
 * No installer is run here; this only produces a verifiable download descriptor.
 */
export async function resolveForgeInstallerIntegrity(gameVersion, forgeVersion, {
  fetchImpl = fetch, signal
} = {}) {
  const descriptor = createForgeInstallerDescriptor(gameVersion, forgeVersion);
  const [head, checksum] = await Promise.all([
    fetchImpl(descriptor.url, { method: 'HEAD', signal }),
    fetchImpl(descriptor.sha1Url, { signal, headers: { Accept: 'text/plain' } })
  ]);
  const origin = new URL(descriptor.url).origin;
  for (const [response, label] of [[head, 'Forge installer'], [checksum, 'Forge checksum']]) {
    if (!response.ok) throw new Error(`${label} integrity request failed (${response.status})`);
    if (response.url && requireHttps(response.url, label).origin !== origin) {
      throw new Error(`${label} redirected to an unexpected origin`);
    }
  }
  const rawSize = head.headers?.get?.('content-length');
  const size = rawSize && /^\d+$/.test(rawSize) ? Number(rawSize) : NaN;
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error('Forge installer is missing an exact positive content length');
  }
  const text = await checksum.text();
  const match = text.trim().match(/^([a-f0-9]{40})(?:\s+\*?[^\s]+)?$/i);
  if (!match) throw new Error('Forge installer has an invalid SHA-1 sidecar');
  return { ...descriptor, size, sha1: match[1].toLowerCase(), verifiedMetadata: true };
}



function normalizeForgeProcessorData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid Forge processor data map');
  }
  const entries = Object.entries(data);
  if (entries.length > 200) throw new Error('Forge processor data map is too large');
  const normalized = {};
  for (const [key, raw] of entries) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) throw new Error('Invalid Forge processor data key');
    let value = raw;
    let side = 'client';
    if (Array.isArray(raw)) {
      if (raw.length !== 2 || !['client', 'server'].includes(raw[0])) {
        throw new Error('Invalid Forge processor data entry: ' + key);
      }
      [side, value] = raw;
    }
    if (typeof value !== 'string' || value.length > 4096 || value.includes('\0')) {
      throw new Error('Invalid Forge processor data value: ' + key);
    }
    normalized[key] = { side, value };
  }
  return normalized;
}

const FORGE_MAIN_CLASSES = new Set([
  'net.minecraft.launchwrapper.Launch',
  'cpw.mods.modlauncher.Launcher',
  'cpw.mods.bootstraplauncher.BootstrapLauncher'
]);

function validateMavenCoordinate(value, label) {
  if (typeof value !== 'string' || value.length > 300) throw new Error(`Invalid ${label} coordinate`);
  const parts = value.split(':');
  if (parts.length < 3 || parts.length > 4 || parts.some(part => !part || part === '.' || part === '..' || /[^A-Za-z0-9_.+-]/.test(part))) {
    throw new Error(`Invalid ${label} coordinate`);
  }
  return value;
}

/**
 * Validate the JSON metadata inside an official Forge installer without running
 * its processor commands. The returned processors are descriptive only; the
 * launcher must not execute them until a separately sandboxed processor engine
 * has explicit allowlists and path/network controls.
 */
export function parseForgeInstallerProfile({
  installProfile, versionMetadata, gameVersion, forgeVersion
} = {}) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const forge = validateForgeBuild(forgeVersion);
  if (!installProfile || typeof installProfile !== 'object' || Array.isArray(installProfile)) {
    throw new Error('Forge installer profile JSON is required');
  }
  const profileMinecraft = installProfile.minecraft || installProfile.install?.minecraft;
  if (profileMinecraft !== game) throw new Error('Forge installer profile targets a different Minecraft version');
  const profileVersion = installProfile.version || installProfile.install?.version;
  if (typeof profileVersion !== 'string' || !profileVersion.includes(forge)) {
    throw new Error('Forge installer profile does not match the selected Forge build');
  }

  const metadata = installProfile.versionInfo && typeof installProfile.versionInfo === 'object'
    ? installProfile.versionInfo
    : versionMetadata;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('Forge version metadata JSON is required');
  }
  const expectedId = installProfile.id || profileVersion;
  const acceptedIds = new Set([expectedId, profileVersion, `${game}-forge-${forge}`]);
  if (!acceptedIds.has(metadata.id)) {
    throw new Error('Forge version metadata ID does not match the installer profile');
  }
  if (metadata.inheritsFrom !== game) {
    throw new Error('Forge version metadata does not inherit the selected Minecraft version');
  }
  if (!FORGE_MAIN_CLASSES.has(metadata.mainClass)) {
    throw new Error('Forge version metadata has an unsupported client main class');
  }
  if (!Array.isArray(metadata.libraries)) throw new Error('Forge version metadata library list is missing');
  const libraries = metadata.libraries.map(library => {
    if (!library || typeof library !== 'object') throw new Error('Invalid Forge library entry');
    validateMavenCoordinate(library.name, 'Forge library');
    const artifact = library.downloads?.artifact;
    if (!artifact) throw new Error(`Forge library is missing a verified artifact descriptor: ${library.name}`);
    const url = requireHttps(artifact.url, 'Forge library artifact');
    if (url.search || url.hash || !/^[a-f0-9]{40}$/i.test(artifact.sha1 || '') ||
        !Number.isSafeInteger(artifact.size) || artifact.size <= 0 ||
        typeof artifact.path !== 'string' || artifact.path.includes('\\') || artifact.path.startsWith('/') ||
        artifact.path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error(`Forge library integrity metadata is invalid: ${library.name}`);
    }
    return { coordinate: library.name, path: artifact.path, url: url.href, sha1: artifact.sha1.toLowerCase(), size: artifact.size };
  });
  const seen = new Set();
  for (const library of libraries) {
    if (seen.has(library.path)) throw new Error(`Duplicate Forge library path: ${library.path}`);
    seen.add(library.path);
  }

  const rawProcessorLibraries = installProfile.libraries ?? installProfile.install?.libraries ?? [];
  if (!Array.isArray(rawProcessorLibraries) || rawProcessorLibraries.length > 200) {
    throw new Error('Invalid Forge processor library catalogue');
  }
  const processorLibraries = [];
  const unresolvedProcessorLibraries = [];
  const processorLibraryPaths = new Set();
  for (const library of rawProcessorLibraries) {
    if (!library || typeof library !== 'object' || Array.isArray(library)) {
      throw new Error('Invalid Forge processor library entry');
    }
    const coordinate = validateMavenCoordinate(library.name, 'Forge processor library');
    const artifact = library.downloads?.artifact;
    if (!artifact) {
      unresolvedProcessorLibraries.push(coordinate);
      continue;
    }
    const url = requireHttps(artifact.url, 'Forge processor library artifact');
    if (url.search || url.hash || !/^[a-f0-9]{40}$/i.test(artifact.sha1 || '') ||
        !Number.isSafeInteger(artifact.size) || artifact.size <= 0 ||
        typeof artifact.path !== 'string' || artifact.path.includes('\\') || artifact.path.startsWith('/') ||
        artifact.path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error(`Forge processor library integrity metadata is invalid: ${coordinate}`);
    }
    if (processorLibraryPaths.has(artifact.path)) {
      throw new Error(`Duplicate Forge processor library path: ${artifact.path}`);
    }
    processorLibraryPaths.add(artifact.path);
    processorLibraries.push({
      coordinate,
      path: artifact.path,
      url: url.href,
      sha1: artifact.sha1.toLowerCase(),
      size: artifact.size
    });
  }

  const processors = installProfile.processors ?? installProfile.install?.processors ?? [];
  if (!Array.isArray(processors) || processors.length > 200) throw new Error('Invalid Forge processor list');
  const normalizedProcessors = processors.map(processor => {
    if (!processor || typeof processor !== 'object' || Array.isArray(processor)) throw new Error('Invalid Forge processor entry');
    const sides = processor.sides ?? ['client', 'server'];
    if (!Array.isArray(sides) || sides.some(side => !['client', 'server'].includes(side))) {
      throw new Error('Forge processor contains an invalid side selector');
    }
    const jar = validateMavenCoordinate(processor.jar, 'Forge processor');
    const classpath = processor.classpath ?? [];
    const args = processor.args ?? [];
    if (!Array.isArray(classpath) || classpath.length > 200 || !Array.isArray(args) || args.length > 500 ||
        classpath.some(item => { try { validateMavenCoordinate(item, 'Forge processor classpath'); return false; } catch { return true; } }) ||
        args.some(item => typeof item !== 'string' || item.length > 4096)) {
      throw new Error('Forge processor arguments or classpath are invalid');
    }
    return { jar, sides: [...sides], classpath: [...classpath], args: [...args], executionEnabled: false };
  });

  return {
    gameVersion: game,
    forgeVersion: forge,
    versionId: metadata.id,
    mainClass: metadata.mainClass,
    metadata,
    libraries,
    processorLibraries,
    unresolvedProcessorLibraries,
    processors: normalizedProcessors,
    data: normalizeForgeProcessorData(installProfile.data ?? installProfile.install?.data ?? {}),
    requiresProcessors: normalizedProcessors.length > 0,
    processorsExecuted: false,
    installProfileValidated: true
  };
}


/** Build a native verified-download plan for the official Forge installer JAR. */
export function createForgeInstallerFilePlan(integrity, { instanceId } = {}) {
  if (!integrity || integrity.verifiedMetadata !== true ||
      typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
      typeof integrity.gameVersion !== 'string' || !/^1\.\d+(?:\.\d+)?$/.test(integrity.gameVersion) ||
      typeof integrity.forgeVersion !== 'string' || !/^[0-9][0-9A-Za-z.+_-]{0,79}$/.test(integrity.forgeVersion) ||
      typeof integrity.url !== 'string' || !/^https:\/\//i.test(integrity.url) ||
      !/^[a-f0-9]{40}$/i.test(integrity.sha1 || '') ||
      !Number.isSafeInteger(integrity.size) || integrity.size <= 0) {
    throw new Error('A verified Forge installer descriptor and managed instance are required');
  }
  const url = new URL(integrity.url);
  if (url.origin !== 'https://maven.minecraftforge.net' || url.username || url.password || url.search || url.hash) {
    throw new Error('Forge installer URL is not on the official Maven origin');
  }
  const expected = createForgeInstallerDescriptor(integrity.gameVersion, integrity.forgeVersion);
  if (url.href !== expected.url || integrity.filename !== expected.filename) {
    throw new Error('Forge installer descriptor does not match the selected official build');
  }
  return {
    instanceId,
    gameVersion: integrity.gameVersion,
    files: [{
      type: 'file',
      path: 'forge-installers/' + expected.filename,
      url: expected.url,
      sha1: integrity.sha1.toLowerCase(),
      size: integrity.size
    }]
  };
}
