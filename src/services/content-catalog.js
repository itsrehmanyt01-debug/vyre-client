import { searchProjects } from './modrinth.js';
import { searchCurseForge, getCurseForgeLoaderType, CURSEFORGE_PROXY_CONFIGURED } from './curseforge.js';

export const CONTENT_CATEGORIES = Object.freeze({
  mods: Object.freeze({ label: 'Mods', modrinth: 'mod', curseForgeClassId: 6 }),
  modpacks: Object.freeze({ label: 'Modpacks', modrinth: 'modpack', curseForgeClassId: 4471 }),
  resourcepacks: Object.freeze({ label: 'Resource Packs', modrinth: 'resourcepack', curseForgeClassId: 12 }),
  shaders: Object.freeze({ label: 'Shaders', modrinth: 'shader', curseForgeClassId: 6552 }),
  worlds: Object.freeze({ label: 'Worlds', modrinth: null, curseForgeClassId: 17 })
});

const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function fromModrinth(project, category) {
  return {
    id: 'modrinth:' + project.project_id,
    projectId: project.project_id,
    slug: project.slug || project.project_id,
    title: project.title || 'Untitled project',
    description: project.description || '',
    category,
    source: 'Modrinth',
    iconUrl: project.icon_url || null,
    downloads: Number(project.downloads) || 0,
    author: project.author || '',
    url: project.project_id ? 'https://modrinth.com/' + category.slice(0, -1) + '/' + encodeURIComponent(project.slug || project.project_id) : null,
    raw: project
  };
}

function fromCurseForge(project, category) {
  return {
    id: 'curseforge:' + project.id,
    projectId: String(project.id),
    slug: project.slug || String(project.id),
    title: project.name || 'Untitled project',
    description: project.summary || '',
    category,
    source: 'CurseForge',
    iconUrl: project.logo?.url || null,
    downloads: Number(project.downloadCount) || 0,
    author: project.authors?.[0]?.name || '',
    url: 'https://www.curseforge.com/minecraft/' + category + '/' + encodeURIComponent(project.slug || String(project.id)),
    raw: project
  };
}

export function mergeContentResults(results) {
  const merged = new Map();
  for (const item of results || []) {
    const key = [item.category, normalize(item.title)].join(':');
    if (!normalize(item.title)) continue;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...item, sources: [item.source], sourceIds: [item.id] });
      continue;
    }
    if (!existing.sources.includes(item.source)) existing.sources.push(item.source);
    existing.sourceIds.push(item.id);
    if (!existing.iconUrl && item.iconUrl) existing.iconUrl = item.iconUrl;
    if (item.downloads > existing.downloads) existing.downloads = item.downloads;
    if (item.description.length > existing.description.length) existing.description = item.description;
  }
  return [...merged.values()].sort((a, b) => b.downloads - a.downloads || a.title.localeCompare(b.title));
}

export async function searchCombinedContent({
  category = 'mods',
  query = '',
  gameVersion = '',
  loader = 'Vanilla',
  limit = 18
} = {}) {
  const config = CONTENT_CATEGORIES[category];
  if (!config) throw new TypeError('Unsupported content category: ' + category);
  const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 18)));
  const tasks = [];
  if (config.modrinth) {
    tasks.push(searchProjects({
      query,
      facets: [[`project_type:${config.modrinth}`]],
      limit: safeLimit
    }).then(data => (data.hits || []).map(item => fromModrinth(item, category))));
  }
  if (CURSEFORGE_PROXY_CONFIGURED) {
    tasks.push(searchCurseForge({
      searchFilter: query,
      classId: config.curseForgeClassId,
      gameVersion,
      pageSize: safeLimit,
      modLoaderType: loader === 'Vanilla' ? 0 : getCurseForgeLoaderType(loader)
    }).then(data => (data.data || []).map(item => fromCurseForge(item, category))));
  }
  if (!tasks.length) {
    throw new Error(category === 'worlds'
      ? 'World discovery requires the CurseForge proxy to be configured.'
      : 'No content providers are configured.');
  }
  const settled = await Promise.allSettled(tasks);
  const items = settled.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  const errors = settled.filter(result => result.status === 'rejected').map(result => result.reason?.message || 'Provider request failed');
  if (!items.length && errors.length) throw new Error(errors.join(' · '));
  return {
    items: mergeContentResults(items),
    providers: {
      modrinth: config.modrinth ? settled[0]?.status === 'fulfilled' : false,
      curseforge: CURSEFORGE_PROXY_CONFIGURED && settled[config.modrinth ? 1 : 0]?.status === 'fulfilled'
    },
    errors
  };
}

export { fromCurseForge, fromModrinth };
