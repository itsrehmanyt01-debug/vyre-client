/**
 * Stable-channel update metadata for VYRE.
 * Native hosts must verify the artifact checksum/signature before installing.
 */
export const CURRENT_VERSION = '0.1.0';
export const UPDATE_MANIFEST_URL = 'https://raw.githubusercontent.com/itsrehmanyt01-debug/vyre-client/main/updates/stable.json';

export function compareVersions(a, b) {
  const parse = value => String(value).replace(/^v/, '').split(/[+-]/, 1)[0].split('.').map(n => Number.parseInt(n, 10) || 0);
  const left = parse(a), right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

export async function fetchUpdateManifest({ fetchImpl = fetch, url = UPDATE_MANIFEST_URL } = {}) {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (!response.ok) throw new Error(`Update check failed (HTTP ${response.status}).`);
  const manifest = await response.json();
  if (!manifest || manifest.channel !== 'stable' || typeof manifest.version !== 'string' ||
      !/^[0-9]+[.][0-9]+[.][0-9]+$/.test(manifest.version) || !manifest.platforms || typeof manifest.platforms !== 'object') {
    throw new Error('The VYRE update manifest is invalid.');
  }
  return manifest;
}

export async function checkForUpdate(options = {}) {
  const manifest = await fetchUpdateManifest(options);
  return { available: compareVersions(manifest.version, options.currentVersion || CURRENT_VERSION) > 0, manifest };
}
