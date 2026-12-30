const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const SHA1 = /^[a-f0-9]{40}$/i;

function validateArtifact(item) {
  if (!item || typeof item !== 'object' ||
      typeof item.coordinate !== 'string' ||
      !/^[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+(?::[A-Za-z0-9_.+-]+)?$/.test(item.coordinate) ||
      typeof item.path !== 'string' || item.path.startsWith('/') || item.path.includes('\\') ||
      item.path.split('/').some(part => !part || part === '.' || part === '..') ||
      typeof item.url !== 'string' || !/^https:\/\//i.test(item.url) ||
      !SHA1.test(item.sha1 || '') || !Number.isSafeInteger(item.size) || item.size <= 0) {
    throw new Error('Forge game library is missing verified artifact metadata');
  }
  const url = new URL(item.url);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Forge game library URL contains unsafe components');
  }
  return { coordinate: item.coordinate, path: item.path, url: url.href, sha1: item.sha1.toLowerCase(), size: item.size };
}

/** Create a verified, instance-scoped download plan for Forge runtime/game libraries only. */
export function createForgeLibraryFilePlan(profile, { instanceId } = {}) {
  if (!profile || profile.installProfileValidated !== true || !Array.isArray(profile.libraries) ||
      profile.libraries.length > 1000 || typeof instanceId !== 'string' ||
      !SAFE_ID.test(instanceId) || instanceId === '.' || instanceId === '..') {
    throw new Error('A validated Forge profile and safe instance ID are required');
  }
  const byPath = new Map();
  for (const raw of profile.libraries) {
    const artifact = validateArtifact(raw);
    const path = 'libraries/' + artifact.path;
    const previous = byPath.get(path);
    if (previous && (previous.url !== artifact.url || previous.sha1 !== artifact.sha1 || previous.size !== artifact.size)) {
      throw new Error('Conflicting Forge game library destination: ' + path);
    }
    byPath.set(path, { ...artifact, path, type: 'file', executable: false, kind: 'forge-game-library' });
  }
  const files = [...byPath.values()];
  return {
    instanceId,
    root: 'instances/' + instanceId,
    files,
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    verified: true,
    executable: false
  };
}
