const FABRIC_META = 'https://meta.fabricmc.net/v2';

function requireHttpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`Invalid ${label} URL`); }
  if (url.protocol !== 'https:') throw new Error(`${label} URL must use HTTPS`);
  return url;
}

function validateVersion(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100 || /[\/\s\\]/.test(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

export async function getFabricLoaderVersions(gameVersion, { fetchImpl = fetch, signal } = {}) {
  const version = validateVersion(gameVersion, 'Minecraft version');
  const url = `${FABRIC_META}/versions/loader/${encodeURIComponent(version)}`;
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Fabric metadata request failed (${response.status})`);
  if (response.url && requireHttpsUrl(response.url, 'Fabric metadata').origin !== new URL(FABRIC_META).origin) {
    throw new Error('Fabric metadata redirected to an unexpected origin');
  }
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error('Invalid Fabric loader version list');
  return entries.filter(item =>
    typeof item?.loader?.version === 'string' &&
    typeof item?.intermediary?.version === 'string' &&
    item.intermediary.version === version
  );
}

export function validateFabricProfile(profile, gameVersion, loaderVersion) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const loader = validateVersion(loaderVersion, 'Fabric loader version');
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new Error('Invalid Fabric launcher profile');
  }
  if (profile.inheritsFrom !== game) throw new Error('Fabric profile does not inherit the selected Minecraft version');
  if (typeof profile.id !== 'string' || !profile.id.startsWith(`fabric-loader-${loader}-${game}`)) {
    throw new Error('Fabric profile ID does not match the selected loader and game version');
  }
  if (typeof profile.mainClass !== 'string' ||
      !/^net\.fabricmc\.loader\.(?:impl\.launch\.knot\.KnotClient|launch\.knot\.KnotClient)$/.test(profile.mainClass)) {
    throw new Error('Fabric profile contains an unsupported client main class');
  }
  if (!Array.isArray(profile.libraries)) throw new Error('Fabric profile library list is missing');

  const libraries = profile.libraries.map(library => {
    if (!library || typeof library.name !== 'string') throw new Error('Invalid Fabric library coordinate');
    const parts = library.name.split(':');
    if (parts.length !== 3 || parts.some(part => !part || part === '.' || part === '..' || /[\\/\\\\]/.test(part))) {
      throw new Error(`Invalid Fabric Maven coordinate: ${library.name}`);
    }
    const base = requireHttpsUrl(library.url || 'https://maven.fabricmc.net/', 'Fabric Maven');
    if (base.username || base.password) throw new Error('Fabric Maven URL cannot contain credentials');
    const [group, artifact, version] = parts;
    const path = `${group.replace(/\./g, '/')}/${artifact}/${version}/${artifact}-${version}.jar`;
    const sha1 = typeof library.sha1 === 'string' && /^[a-f0-9]{40}$/i.test(library.sha1) ? library.sha1.toLowerCase() : null;
    const size = Number.isSafeInteger(library.size) && library.size >= 0 ? library.size : null;
    return { coordinate: library.name, url: new URL(path, base.href.endsWith('/') ? base : `${base.href}/`).href, path: `libraries/${path}`, sha1, size };
  });
  const seen = new Set();
  for (const library of libraries) {
    if (seen.has(library.path)) throw new Error(`Duplicate Fabric library: ${library.coordinate}`);
    seen.add(library.path);
  }
  return {
    id: profile.id,
    inheritsFrom: game,
    loaderVersion: loader,
    mainClass: profile.mainClass,
    libraries,
    arguments: profile.arguments || null,
    hasCompleteIntegrityMetadata: libraries.every(item => item.sha1 && item.size !== null)
  };
}

export async function getFabricInstallMetadata(gameVersion, loaderVersion, { fetchImpl = fetch, signal } = {}) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const loader = validateVersion(loaderVersion, 'Fabric loader version');
  const url = `${FABRIC_META}/versions/loader/${encodeURIComponent(game)}/${encodeURIComponent(loader)}/profile/json`;
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Fabric profile request failed (${response.status})`);
  if (response.url && requireHttpsUrl(response.url, 'Fabric profile').origin !== new URL(FABRIC_META).origin) {
    throw new Error('Fabric profile redirected to an unexpected origin');
  }
  return validateFabricProfile(await response.json(), game, loader);
}

/**
 * Produces a strict, verified download list only when Fabric metadata includes
 * exact SHA-1 and byte-size values. No guessed hashes or unverified JARs.
 */
export function createFabricLibraryDownloadPlan(profile) {
  if (!profile || !Array.isArray(profile.libraries) || !profile.libraries.length) {
    throw new Error('A validated Fabric profile with libraries is required');
  }
  const missing = profile.libraries.filter(item => !item.sha1 || item.size === null);
  if (missing.length) {
    throw new Error(`Fabric library integrity metadata is incomplete (${missing.length} files); installation is blocked until SHA-1 and exact sizes can be verified`);
  }
  return profile.libraries.map(item => ({
    path: item.path,
    url: item.url,
    sha1: item.sha1,
    size: item.size,
    kind: 'fabric-library'
  }));
}

/**
 * Resolve Maven integrity metadata from the artifact repository itself.
 * Fabric's launcher profile often omits byte sizes and checksums; this
 * obtains the conventional .sha1 sidecar and HEAD content-length. Any
 * redirect away from the artifact's origin, malformed checksum, or absent
 * length fails closed rather than creating an unverified install entry.
 */
export async function resolveFabricLibraryIntegrity(profile, { fetchImpl = fetch, signal } = {}) {
  if (!profile || !Array.isArray(profile.libraries) || !profile.libraries.length) {
    throw new Error('A validated Fabric profile with libraries is required');
  }
  const libraries = [];
  for (const item of profile.libraries) {
    const artifactUrl = requireHttpsUrl(item.url, 'Fabric library');
    if (artifactUrl.username || artifactUrl.password || artifactUrl.search || artifactUrl.hash) {
      throw new Error('Fabric library URL contains unsupported URL components');
    }
    const checksumUrl = new URL(`${artifactUrl.pathname}.sha1`, artifactUrl.origin);
    const [head, checksum] = await Promise.all([
      fetchImpl(artifactUrl.href, { method: 'HEAD', signal }),
      fetchImpl(checksumUrl.href, { signal, headers: { Accept: 'text/plain' } })
    ]);
    for (const [response, label] of [[head, 'Fabric artifact'], [checksum, 'Fabric checksum']]) {
      if (!response.ok) throw new Error(`${label} integrity request failed (${response.status})`);
      if (response.url && requireHttpsUrl(response.url, label).origin !== artifactUrl.origin) {
        throw new Error(`${label} redirected to an unexpected origin`);
      }
    }
    const sizeHeader = head.headers?.get?.('content-length');
    const size = sizeHeader && /^\d+$/.test(sizeHeader) ? Number(sizeHeader) : NaN;
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new Error(`Fabric artifact is missing an exact content length: ${item.path}`);
    }
    const checksumText = await checksum.text();
    const match = checksumText.trim().match(/^([a-f0-9]{40})(?:\s+\*?[^\s]+)?$/i);
    if (!match) throw new Error(`Fabric artifact has an invalid SHA-1 sidecar: ${item.path}`);
    libraries.push({ ...item, size, sha1: match[1].toLowerCase() });
  }
  return { ...profile, libraries, hasCompleteIntegrityMetadata: true };
}



/**
 * Merge a fully integrity-verified Fabric profile into resolved Mojang metadata.
 * The resulting library shape is the one consumed by the existing Mojang
 * installer and launch-config pipeline; unverified Fabric artifacts are rejected.
 */
export function applyFabricProfileToMinecraftMetadata(metadata, profile) {
  if (!metadata || typeof metadata.id !== 'string' || !profile ||
      profile.inheritsFrom !== metadata.id || typeof profile.mainClass !== 'string') {
    throw new Error('A matching resolved Minecraft version and Fabric profile are required');
  }
  const fabricDownloads = createFabricLibraryDownloadPlan(profile);
  const fabricLibraries = profile.libraries.map((library, index) => {
    const download = fabricDownloads[index];
    const path = download.path.startsWith('libraries/') ? download.path.slice('libraries/'.length) : download.path;
    return {
      name: library.coordinate,
      url: new URL('.', download.url).href,
      downloads: {
        artifact: {
          path,
          url: download.url,
          sha1: download.sha1,
          size: download.size
        }
      }
    };
  });
  const existingPaths = new Set((metadata.libraries || [])
    .map(item => item?.downloads?.artifact?.path)
    .filter(Boolean));
  for (const library of fabricLibraries) {
    const path = library.downloads.artifact.path;
    if (existingPaths.has(path)) throw new Error(`Fabric library conflicts with an existing Minecraft library: ${path}`);
    existingPaths.add(path);
  }

  const baseArguments = metadata.arguments && typeof metadata.arguments === 'object' ? metadata.arguments : {};
  const fabricArguments = profile.arguments && typeof profile.arguments === 'object' ? profile.arguments : {};
  const mergeArgumentList = key => {
    const base = baseArguments[key] ?? [];
    const extra = fabricArguments[key] ?? [];
    if (!Array.isArray(base) || !Array.isArray(extra)) {
      throw new Error(`Invalid Fabric ${key} launch arguments`);
    }
    return [...base, ...extra];
  };
  const hasArguments = metadata.arguments || profile.arguments;
  const mergedArguments = hasArguments ? {
    ...baseArguments,
    ...fabricArguments,
    game: mergeArgumentList('game'),
    jvm: mergeArgumentList('jvm')
  } : undefined;

  return {
    ...metadata,
    mainClass: profile.mainClass,
    libraries: [...(metadata.libraries || []), ...fabricLibraries],
    ...(mergedArguments ? { arguments: mergedArguments } : {})
  };
}
