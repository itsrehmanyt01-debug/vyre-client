const FORGE_PROMOTIONS_URL = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge/';

function validateVersion(value, label) {
  if (typeof value !== 'string' || !/^1\\.\\d+(?:\\.\\d+)?$/.test(value)) {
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
  const size = rawSize && /^\\d+$/.test(rawSize) ? Number(rawSize) : NaN;
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error('Forge installer is missing an exact positive content length');
  }
  const text = await checksum.text();
  const match = text.trim().match(/^([a-f0-9]{40})(?:\\s+\\*?[^\\s]+)?$/i);
  if (!match) throw new Error('Forge installer has an invalid SHA-1 sidecar');
  return { ...descriptor, size, sha1: match[1].toLowerCase(), verifiedMetadata: true };
}
