const QUILT_META = 'https://meta.quiltmc.org/v3';

function requireHttpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`Invalid ${label} URL`); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(`${label} URL must use credential-free HTTPS`);
  return url;
}

function validateVersion(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100 || /[\\/\\s\\\\]/.test(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

export async function getQuiltLoaderVersions(gameVersion, { fetchImpl = fetch, signal } = {}) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const url = `${QUILT_META}/versions/loader/${encodeURIComponent(game)}`;
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Quilt metadata request failed (${response.status})`);
  if (response.url && requireHttpsUrl(response.url, 'Quilt metadata').origin !== new URL(QUILT_META).origin) {
    throw new Error('Quilt metadata redirected to an unexpected origin');
  }
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error('Invalid Quilt loader version list');
  return entries.filter(item => typeof item?.loader?.version === 'string' &&
    typeof item?.intermediary?.version === 'string' && item.intermediary.version === game);
}

export function validateQuiltProfile(profile, gameVersion, loaderVersion) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const loader = validateVersion(loaderVersion, 'Quilt loader version');
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('Invalid Quilt launcher profile');
  if (profile.inheritsFrom !== game) throw new Error('Quilt profile does not inherit the selected Minecraft version');
  if (typeof profile.id !== 'string' || !profile.id.startsWith(`quilt-loader-${loader}-${game}`)) {
    throw new Error('Quilt profile ID does not match the selected loader and game version');
  }
  if (profile.mainClass !== 'org.quiltmc.loader.impl.launch.knot.KnotClient') {
    throw new Error('Quilt profile contains an unsupported client main class');
  }
  if (!Array.isArray(profile.libraries) || !profile.libraries.length) throw new Error('Quilt profile library list is missing');
  const libraries = profile.libraries.map(library => {
    if (!library || typeof library.name !== 'string') throw new Error('Invalid Quilt library coordinate');
    const parts = library.name.split(':');
    if (parts.length !== 3 || parts.some(part => !part || part === '.' || part === '..' || /[\\/\\\\]/.test(part))) {
      throw new Error(`Invalid Quilt Maven coordinate: ${library.name}`);
    }
    const base = requireHttpsUrl(library.url || 'https://maven.quiltmc.org/repository/release/', 'Quilt Maven');
    if (base.search || base.hash) throw new Error('Quilt Maven URL contains unsupported URL components');
    const [group, artifact, version] = parts;
    const path = `${group.replace(/\\./g, '/')}/${artifact}/${version}/${artifact}-${version}.jar`;
    const sha1 = typeof library.sha1 === 'string' && /^[a-f0-9]{40}$/i.test(library.sha1) ? library.sha1.toLowerCase() : null;
    const size = Number.isSafeInteger(library.size) && library.size >= 0 ? library.size : null;
    return { coordinate: library.name, url: new URL(path, base.href.endsWith('/') ? base : `${base.href}/`).href,
      path: `libraries/${path}`, sha1, size };
  });
  const seen = new Set();
  for (const library of libraries) {
    if (seen.has(library.path)) throw new Error(`Duplicate Quilt library: ${library.coordinate}`);
    seen.add(library.path);
  }
  return { id: profile.id, inheritsFrom: game, loaderVersion: loader, mainClass: profile.mainClass,
    libraries, arguments: profile.arguments || null,
    hasCompleteIntegrityMetadata: libraries.every(item => item.sha1 && item.size !== null) };
}

export async function getQuiltInstallMetadata(gameVersion, loaderVersion, { fetchImpl = fetch, signal } = {}) {
  const game = validateVersion(gameVersion, 'Minecraft version');
  const loader = validateVersion(loaderVersion, 'Quilt loader version');
  const url = `${QUILT_META}/versions/loader/${encodeURIComponent(game)}/${encodeURIComponent(loader)}/profile/json`;
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Quilt profile request failed (${response.status})`);
  if (response.url && requireHttpsUrl(response.url, 'Quilt profile').origin !== new URL(QUILT_META).origin) {
    throw new Error('Quilt profile redirected to an unexpected origin');
  }
  return validateQuiltProfile(await response.json(), game, loader);
}

export async function resolveQuiltLibraryIntegrity(profile, { fetchImpl = fetch, signal } = {}) {
  if (!profile || !Array.isArray(profile.libraries) || !profile.libraries.length) throw new Error('A validated Quilt profile with libraries is required');
  const libraries = [];
  for (const item of profile.libraries) {
    const artifactUrl = requireHttpsUrl(item.url, 'Quilt library');
    if (artifactUrl.search || artifactUrl.hash) throw new Error('Quilt library URL contains unsupported URL components');
    const checksumUrl = new URL(`${artifactUrl.pathname}.sha1`, artifactUrl.origin);
    const [head, checksum] = await Promise.all([
      fetchImpl(artifactUrl.href, { method: 'HEAD', signal }),
      fetchImpl(checksumUrl.href, { signal, headers: { Accept: 'text/plain' } })
    ]);
    for (const [response, label] of [[head, 'Quilt artifact'], [checksum, 'Quilt checksum']]) {
      if (!response.ok) throw new Error(`${label} integrity request failed (${response.status})`);
      if (response.url && requireHttpsUrl(response.url, label).origin !== artifactUrl.origin) throw new Error(`${label} redirected to an unexpected origin`);
    }
    const sizeHeader = head.headers?.get?.('content-length');
    const size = sizeHeader && /^\\d+$/.test(sizeHeader) ? Number(sizeHeader) : NaN;
    if (!Number.isSafeInteger(size) || size < 0) throw new Error(`Quilt artifact is missing an exact content length: ${item.path}`);
    const match = (await checksum.text()).trim().match(/^([a-f0-9]{40})(?:\\s+\\*?[^\\s]+)?$/i);
    if (!match) throw new Error(`Quilt artifact has an invalid SHA-1 sidecar: ${item.path}`);
    libraries.push({ ...item, size, sha1: match[1].toLowerCase() });
  }
  return { ...profile, libraries, hasCompleteIntegrityMetadata: true };
}

export function createQuiltLibraryDownloadPlan(profile) {
  if (!profile || !Array.isArray(profile.libraries) || !profile.libraries.length) throw new Error('A validated Quilt profile with libraries is required');
  const missing = profile.libraries.filter(item => !item.sha1 || item.size === null);
  if (missing.length) throw new Error(`Quilt library integrity metadata is incomplete (${missing.length} files)`);
  return profile.libraries.map(item => ({ path: item.path, url: item.url, sha1: item.sha1, size: item.size, kind: 'quilt-library' }));
}

export function applyQuiltProfileToMinecraftMetadata(metadata, profile) {
  if (!metadata || typeof metadata.id !== 'string' || !profile || profile.inheritsFrom !== metadata.id ||
      profile.mainClass !== 'org.quiltmc.loader.impl.launch.knot.KnotClient') {
    throw new Error('A matching resolved Minecraft version and Quilt profile are required');
  }
  const downloads = createQuiltLibraryDownloadPlan(profile);
  const libraries = profile.libraries.map((library, index) => {
    const download = downloads[index];
    return { name: library.coordinate, downloads: { artifact: {
      path: download.path.slice('libraries/'.length), url: download.url, sha1: download.sha1, size: download.size
    } } };
  });
  const existing = new Set((metadata.libraries || []).map(item => item?.downloads?.artifact?.path).filter(Boolean));
  for (const library of libraries) {
    const path = library.downloads.artifact.path;
    if (existing.has(path)) throw new Error(`Quilt library conflicts with an existing Minecraft library: ${path}`);
    existing.add(path);
  }
  const base = metadata.arguments && typeof metadata.arguments === 'object' ? metadata.arguments : {};
  const extra = profile.arguments && typeof profile.arguments === 'object' ? profile.arguments : {};
  const merge = key => {
    const left = base[key] ?? [], right = extra[key] ?? [];
    if (!Array.isArray(left) || !Array.isArray(right)) throw new Error(`Invalid Quilt ${key} launch arguments`);
    return [...left, ...right];
  };
  const args = metadata.arguments || profile.arguments ? { ...base, ...extra, game: merge('game'), jvm: merge('jvm') } : undefined;
  return { ...metadata, mainClass: profile.mainClass, libraries: [...(metadata.libraries || []), ...libraries],
    ...(args ? { arguments: args } : {}) };
}
