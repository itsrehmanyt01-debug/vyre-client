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
