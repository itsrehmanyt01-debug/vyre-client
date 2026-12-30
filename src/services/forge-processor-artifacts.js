import { resolveForgeProcessorLibraryIntegrity } from './forge-processor-library-integrity.js';

const COORDINATE_PATTERN = /^[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+:[A-Za-z0-9_.+-]+(?::[A-Za-z0-9_.+-]+)?$/;

function validateArtifact(artifact) {
  if (!artifact || typeof artifact !== 'object' ||
      typeof artifact.coordinate !== 'string' || !COORDINATE_PATTERN.test(artifact.coordinate) ||
      typeof artifact.path !== 'string' || artifact.path.startsWith('/') ||
      artifact.path.includes('\\') || artifact.path.split('/').some(part => !part || part === '.' || part === '..') ||
      typeof artifact.url !== 'string' || !/^https:\/\//i.test(artifact.url) ||
      !/^[a-f0-9]{40}$/i.test(artifact.sha1 || '') ||
      !Number.isSafeInteger(artifact.size) || artifact.size <= 0) {
    throw new Error('Forge processor artifact is missing verified download metadata');
  }
  const url = new URL(artifact.url);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Forge processor artifact URL contains unsafe components');
  }
  return {
    coordinate: artifact.coordinate,
    path: artifact.path,
    url: url.href,
    sha1: artifact.sha1.toLowerCase(),
    size: artifact.size
  };
}

/**
 * Match processor tool/classpath coordinates against an explicitly supplied,
 * already-verified artifact catalogue. No Maven URL guessing or network fetching.
 */
export function resolveForgeProcessorArtifacts(profile, processorPlan, {
  artifacts = profile ? [...(profile.libraries ?? []), ...(profile.processorLibraries ?? [])] : undefined,
  maxArtifacts = 200
} = {}) {
  if (!profile || profile.installProfileValidated !== true ||
      !processorPlan || processorPlan.executable !== false ||
      !Array.isArray(processorPlan.requiredCoordinates) ||
      !Array.isArray(artifacts) || artifacts.length > maxArtifacts) {
    throw new Error('Validated Forge profile, processor plan and artifact catalogue are required');
  }
  const catalogue = new Map();
  for (const raw of artifacts) {
    const artifact = validateArtifact(raw);
    const previous = catalogue.get(artifact.coordinate);
    if (previous && (previous.url !== artifact.url || previous.sha1 !== artifact.sha1 ||
        previous.size !== artifact.size || previous.path !== artifact.path)) {
      throw new Error('Conflicting verified Forge artifacts for ' + artifact.coordinate);
    }
    catalogue.set(artifact.coordinate, artifact);
  }

  const downloads = [];
  const missing = [];
  const seen = new Set();
  for (const coordinate of processorPlan.requiredCoordinates) {
    if (typeof coordinate !== 'string' || !COORDINATE_PATTERN.test(coordinate)) {
      throw new Error('Invalid Forge processor dependency coordinate');
    }
    if (seen.has(coordinate)) continue;
    seen.add(coordinate);
    const artifact = catalogue.get(coordinate);
    if (!artifact) {
      missing.push(coordinate);
      continue;
    }
    downloads.push({ ...artifact, purpose: 'forge-processor-dependency' });
  }
  if (missing.length) {
    const error = new Error('Missing verified Forge processor artifacts: ' + missing.join(', '));
    error.missingCoordinates = missing;
    throw error;
  }
  return {
    downloads,
    verified: true,
    executable: false,
    note: 'Verified download plan only; processor commands remain disabled.'
  };
}


/**
 * Resolve only installer-declared, coordinate-only processor libraries from the
 * canonical Forge Maven repository, then match the complete verified catalogue
 * against the processor plan. Unknown coordinates remain hard failures.
 */
export async function resolveForgeProcessorArtifactPlan(profile, processorPlan, {
  fetchImpl = fetch, signal
} = {}) {
  if (!profile || profile.installProfileValidated !== true ||
      !Array.isArray(profile.unresolvedProcessorLibraries)) {
    throw new Error('A validated Forge profile with declared processor libraries is required');
  }
  const required = new Set(processorPlan?.requiredCoordinates ?? []);
  const declaredMissing = profile.unresolvedProcessorLibraries.filter(
    coordinate => required.has(coordinate)
  );
  const resolvedMissing = await resolveForgeProcessorLibraryIntegrity(declaredMissing, {
    fetchImpl, signal
  });
  const combined = {
    ...profile,
    processorLibraries: [...(profile.processorLibraries ?? []), ...resolvedMissing]
  };
  return resolveForgeProcessorArtifacts(combined, processorPlan);
}

/**
 * Convert verified Forge processor tool dependencies into the installer's
 * instance-relative file schema. Maven paths are rooted under libraries/.
 * This downloads tools only; it never executes installer processors.
 */
export function createForgeProcessorDependencyFilePlan(artifactPlan, { instanceId, gameVersion } = {}) {
  if (!artifactPlan || artifactPlan.verified !== true || artifactPlan.executable !== false ||
      !Array.isArray(artifactPlan.downloads) || artifactPlan.downloads.length > 200 ||
      typeof instanceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId) ||
      instanceId === '.' || instanceId === '..' ||
      typeof gameVersion !== 'string' || !/^1\\.\\d+(?:\\.\\d+)?$/.test(gameVersion)) {
    throw new Error('A verified Forge processor artifact plan and safe instance ID are required');
  }
  const seen = new Set();
  const files = artifactPlan.downloads.map(raw => {
    const artifact = validateArtifact(raw);
    const path = 'libraries/' + artifact.path;
    if (seen.has(path)) throw new Error('Duplicate Forge processor dependency path: ' + path);
    seen.add(path);
    return {
      type: 'file',
      path,
      url: artifact.url,
      sha1: artifact.sha1,
      size: artifact.size,
      executable: false,
      kind: 'forge-processor-dependency'
    };
  });
  return {
    instanceId,
    gameVersion,
    root: 'instances/' + instanceId,
    files,
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    verified: true,
    executable: false
  };
}
