const API = 'https://api.modrinth.com/v2';
const USER_AGENT = 'VYRE-CLIENT/0.1.0 (launcher project)';

async function request(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { 'User-Agent': USER_AGENT, ...(options.headers || {}) }
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Modrinth API error ${response.status}: ${detail.slice(0, 180)}`);
  }
  return response.json();
}

export async function searchProjects({ query = '', facets = [], index = 'relevance', limit = 20, offset = 0 } = {}) {
  const params = new URLSearchParams({ query, index, limit: String(limit), offset: String(offset) });
  if (facets.length) params.set('facets', JSON.stringify(facets));
  return request('/search?' + params.toString());
}

export async function getProject(slugOrId) {
  return request('/project/' + encodeURIComponent(slugOrId));
}

export async function getProjectVersions(slugOrId, { gameVersion, loaders = [] } = {}) {
  const params = new URLSearchParams();
  if (gameVersion) params.set('game_versions', JSON.stringify([gameVersion]));
  if (loaders.length) params.set('loaders', JSON.stringify(loaders));
  const suffix = params.size ? '?' + params.toString() : '';
  return request('/project/' + encodeURIComponent(slugOrId) + '/version' + suffix);
}

export async function getVersion(versionId) {
  return request('/version/' + encodeURIComponent(versionId));
}

export async function getLatestGameVersions() {
  return request('/tag/game_version');
}

export async function getLoaders() {
  return request('/tag/loader');
}

// Modrinth version files can include required/optional dependencies.
// The launcher must resolve required dependencies recursively and verify hashes
// before installing. This helper only returns a safe, inspectable install plan.
export function createInstallPlan(version) {
  if (!version || !Array.isArray(version.files)) throw new Error('Invalid Modrinth version metadata');
  const primary = version.files.find(file => file.primary) || version.files[0];
  if (!primary?.url || !primary?.filename || !primary?.hashes?.sha512) {
    throw new Error('Version file is missing a URL, filename, or SHA-512 hash');
  }
  return {
    projectId: version.project_id,
    versionId: version.id,
    filename: primary.filename,
    url: primary.url,
    sha512: primary.hashes.sha512,
    dependencies: (version.dependencies || []).filter(dep => dep.dependency_type === 'required')
  };
}
