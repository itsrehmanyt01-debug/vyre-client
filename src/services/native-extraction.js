import { isMojangLibraryAllowed } from './mojang.js';
const OS_NAMES = { windows: 'windows', win32: 'windows', linux: 'linux', darwin: 'osx', macos: 'osx' };
const SAFE_PATH = value => typeof value === 'string' && value && !value.startsWith('/') &&
  !value.includes('\\') && !/^[a-z]:/i.test(value) &&
  value.split('/').every(part => part && part !== '.' && part !== '..');

/** Resolve platform-specific native classifier archives and Mojang META-INF exclusions. */
export function createNativeExtractionPlan(metadata, target = {}) {
  if (!metadata || typeof metadata.id !== 'string' || !Array.isArray(metadata.libraries)) {
    throw new Error('Resolved Minecraft metadata is required for native extraction');
  }
  const os = OS_NAMES[String(target.os || '').toLowerCase()];
  if (!os) throw new Error('A supported target OS is required for native extraction');
  const arch = String(target.arch || 'x64').toLowerCase();
  if (!['x64', 'x86', 'arm64'].includes(arch)) throw new Error('Unsupported native target architecture');
  const classifierArch = arch === 'x86' ? '32' : '64';
  const archives = [];
  for (const library of metadata.libraries) {
    if (!isMojangLibraryAllowed(library, { os, arch })) continue;
    const nativePattern = library?.natives?.[os];
    if (!nativePattern) continue;
    const classifier = nativePattern.replace(/\$\{arch\}/g, classifierArch);
    const artifact = library.downloads?.classifiers?.[classifier];
    if (!artifact?.path) throw new Error(`Missing native classifier ${classifier} for ${library.name || 'library'}`);
    if (!SAFE_PATH(artifact.path)) throw new Error('Unsafe native classifier archive path');
    archives.push({
      path: `libraries/${artifact.path}`,
      excludes: (library.extract?.exclude || ['META-INF']).map(value => {
        if (typeof value !== 'string' || !value || value.includes('\\') || value.startsWith('/')) {
          throw new Error('Unsafe native archive exclusion path');
        }
  const normalized = value.endsWith('/') ? value.slice(0, -1) : value;
        if (!normalized || normalized.split('/').some(part => !part || part === '.' || part === '..')) {
          throw new Error('Unsafe native archive exclusion path');
        }
        return normalized;
      })
    });
  }
  return { versionId: metadata.id, archives, outputDirectory: `natives/${metadata.id}` };
}
