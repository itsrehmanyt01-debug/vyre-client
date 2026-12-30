const FORGE_MAVEN_ROOT = 'https://maven.minecraftforge.net/';

function parseCoordinate(coordinate) {
  if (typeof coordinate !== 'string' || coordinate.length > 300) {
    throw new Error('Invalid Forge processor dependency coordinate');
  }
  const parts = coordinate.split(':');
  if (parts.length < 3 || parts.length > 4 ||
      parts.some(part => !part || part === '.' || part === '..' || /[^A-Za-z0-9_.+-]/.test(part))) {
    throw new Error('Invalid Forge processor dependency coordinate');
  }
  const [group, artifact, version, classifier] = parts;
  const groupPath = group.split('.').join('/');
  const filename = artifact + '-' + version + (classifier ? '-' + classifier : '') + '.jar';
  const path = groupPath + '/' + artifact + '/' + version + '/' + filename;
  return { coordinate, path, url: new URL(path, FORGE_MAVEN_ROOT).href };
}

/** Build a canonical Forge Maven artifact descriptor from a validated coordinate. */
export function createForgeProcessorLibraryDescriptor(coordinate) {
  const descriptor = parseCoordinate(coordinate);
  return { ...descriptor, sha1Url: descriptor.url + '.sha1', source: 'official-forge-maven' };
}

/**
 * Resolve missing Forge installer tool libraries using the canonical Forge Maven
 * layout. Only the official Forge Maven origin is accepted; size and SHA-1 must
 * be obtained from the server before a descriptor is returned.
 */
export async function resolveForgeProcessorLibraryIntegrity(coordinates, {
  fetchImpl = fetch, signal, maxLibraries = 200
} = {}) {
  if (!Array.isArray(coordinates) || coordinates.length > maxLibraries) {
    throw new Error('A bounded Forge processor library coordinate list is required');
  }
  const unique = [...new Set(coordinates)];
  const descriptors = unique.map(createForgeProcessorLibraryDescriptor);
  const resolved = [];
  for (const descriptor of descriptors) {
    const [head, checksum] = await Promise.all([
      fetchImpl(descriptor.url, { method: 'HEAD', signal }),
      fetchImpl(descriptor.sha1Url, { signal, headers: { Accept: 'text/plain' } })
    ]);
    const origin = new URL(descriptor.url).origin;
    for (const [response, label] of [[head, 'Forge processor library'], [checksum, 'Forge processor library checksum']]) {
      if (!response.ok) throw new Error(label + ' integrity request failed (' + response.status + ')');
      if (response.url) {
        let finalUrl;
        try { finalUrl = new URL(response.url); } catch { throw new Error(label + ' returned an invalid URL'); }
        if (finalUrl.protocol !== 'https:' || finalUrl.origin !== origin || finalUrl.username || finalUrl.password) {
          throw new Error(label + ' redirected to an unexpected origin');
        }
      }
    }
    const rawSize = head.headers?.get?.('content-length');
    const size = rawSize && /^\\d+$/.test(rawSize) ? Number(rawSize) : NaN;
    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new Error('Forge processor library is missing an exact positive content length');
    }
    const text = await checksum.text();
    const match = text.trim().match(/^([a-f0-9]{40})(?:\\s+\\*?[^\\s]+)?$/i);
    if (!match) throw new Error('Forge processor library has an invalid SHA-1 sidecar');
    resolved.push({
      coordinate: descriptor.coordinate,
      path: descriptor.path,
      url: descriptor.url,
      sha1: match[1].toLowerCase(),
      size,
      verifiedMetadata: true,
      source: descriptor.source
    });
  }
  return resolved;
}
