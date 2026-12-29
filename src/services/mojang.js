const META = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

async function json(url, options = {}) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, ...options });
  if (!response.ok) throw new Error(`Minecraft metadata request failed (${response.status})`);
  return response.json();
}

export async function getMinecraftManifest({ signal } = {}) {
  return json(META, { signal });
}

export async function getMinecraftVersion(versionOrUrl, manifest) {
  const entry = /^https:\/\//i.test(versionOrUrl)
    ? { url: versionOrUrl }
    : manifest?.versions?.find(item => item.id === versionOrUrl);
  if (!entry?.url || !/^https:\/\//i.test(entry.url)) {
    throw new Error('Minecraft version was not found in the official HTTPS manifest');
  }
  const metadata = await json(entry.url);
  if (!metadata.id || !metadata.downloads?.client?.url || !metadata.downloads?.client?.sha1) {
    throw new Error('This Minecraft version does not provide a valid client download');
  }
  return metadata;
}

const safePath = value => {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\') ||
      value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe Minecraft install path in metadata');
  }
  return value;
};

const validDownload = download =>
  typeof download?.url === 'string' &&
  /^https:\/\//i.test(download.url) &&
  typeof download.sha1 === 'string' &&
  /^[a-f0-9]{40}$/i.test(download.sha1);

export function createVanillaInstallPlan(metadata) {
  if (!metadata?.id || !validDownload(metadata.downloads?.client)) {
    throw new Error('Invalid Minecraft version metadata: client download must use HTTPS and a SHA-1 hash');
  }
  const files = [];
  const add = (path, download) => {
    if (!download) return;
    if (!validDownload(download)) {
      throw new Error(`Invalid or insecure download metadata for ${path}`);
    }
    files.push({
      path: safePath(path),
      url: download.url,
      sha1: download.sha1.toLowerCase(),
      size: Number.isSafeInteger(download.size) && download.size >= 0 ? download.size : null
    });
  };

  add(`versions/${safePath(metadata.id)}/${safePath(metadata.id)}.jar`, metadata.downloads.client);
  if (metadata.downloads.client_mappings) {
    add(`versions/${safePath(metadata.id)}/${safePath(metadata.id)}.json`, metadata.downloads.client_mappings);
  }
  if (metadata.assetIndex?.url && metadata.assetIndex?.sha1) {
    add(`assets/indexes/${safePath(metadata.assetIndex.id)}.json`, metadata.assetIndex);
  }
  for (const library of metadata.libraries || []) {
    const artifact = library.downloads?.artifact;
    if (artifact?.path) add(`libraries/${artifact.path}`, artifact);
  }

  const unique = new Map();
  for (const file of files) {
    if (unique.has(file.path)) throw new Error(`Duplicate Minecraft install path: ${file.path}`);
    unique.set(file.path, file);
  }

  return {
    gameVersion: metadata.id,
    mainClass: metadata.mainClass || null,
    assetIndex: metadata.assetIndex?.id || null,
    javaVersion: metadata.javaVersion?.majorVersion || null,
    downloads: [...unique.values()],
    warnings: [
      'Native library classifiers and Mojang OS rules must be resolved by the native platform adapter.',
      'Asset objects, logging configuration, inherited versions and launch arguments still need native runtime handling.'
    ]
  };
}



const PLATFORM_OS = {
  windows: 'windows', win32: 'windows', linux: 'linux', darwin: 'osx', macos: 'osx'
};

function platformInfo(platform = {}) {
  const os = PLATFORM_OS[String(platform.os || '').toLowerCase()];
  if (!os) throw new Error('A supported target OS (windows, linux or macOS) is required');
  const arch = String(platform.arch || 'x64').toLowerCase();
  if (!['x64', 'x86', 'arm64'].includes(arch)) throw new Error('Unsupported target architecture');
  return { os, arch, nativeArch: arch === 'x86' ? '32' : '64' };
}

function ruleMatches(rule, platform) {
  if (rule.os?.name && rule.os.name !== platform.os) return false;
  if (rule.os?.arch && rule.os.arch !== platform.arch) return false;
  if (rule.os?.version) {
    try { if (!new RegExp(rule.os.version).test(platform.osVersion || '')) return false; }
    catch { return false; }
  }
  return true;
}

export function isMojangLibraryAllowed(library, platform) {
  const rules = library.rules;
  if (!Array.isArray(rules) || rules.length === 0) return true;
  let allowed = false;
  for (const rule of rules) {
    if (!rule || !['allow', 'disallow'].includes(rule.action)) continue;
    if (ruleMatches(rule, platform)) allowed = rule.action === 'allow';
  }
  return allowed;
}

export function createVanillaInstallPlan(metadata, targetPlatform) {
  if (!metadata?.id || !validDownload(metadata.downloads?.client)) {
    throw new Error('Invalid Minecraft version metadata: client download must use HTTPS and a SHA-1 hash');
  }
  const files = [];
  const add = (path, download, kind = 'file') => {
    if (!download) return;
    if (!validDownload(download)) throw new Error(\`Invalid or insecure download metadata for \${path}\`);
    files.push({
      path: safePath(path), url: download.url, sha1: download.sha1.toLowerCase(),
      size: Number.isSafeInteger(download.size) && download.size >= 0 ? download.size : null, kind
    });
  };

  add(\`versions/\${safePath(metadata.id)}/\${safePath(metadata.id)}.jar\`, metadata.downloads.client, 'client');
  if (metadata.downloads.client_mappings) add(\`versions/\${safePath(metadata.id)}/\${safePath(metadata.id)}.json\`, metadata.downloads.client_mappings, 'mappings');
  if (metadata.assetIndex?.url && metadata.assetIndex?.sha1) add(\`assets/indexes/\${safePath(metadata.assetIndex.id)}.json\`, metadata.assetIndex, 'asset-index');

  const selectedPlatform = targetPlatform ? platformInfo(targetPlatform) : null;
  const libraries = [];
  const nativeLibraries = [];
  for (const library of metadata.libraries || []) {
    if (!library || (selectedPlatform && !isMojangLibraryAllowed(library, selectedPlatform))) continue;
    const artifact = library.downloads?.artifact;
    if (artifact?.path) {
      add(\`libraries/\${artifact.path}\`, artifact, 'library');
      libraries.push(\`libraries/\${safePath(artifact.path)}\`);
    }
    if (selectedPlatform && library.natives?.[selectedPlatform.os]) {
      const classifierName = library.natives[selectedPlatform.os].replace(/\$\{arch\}/g, selectedPlatform.nativeArch);
      const nativeArtifact = library.downloads?.classifiers?.[classifierName];
      if (nativeArtifact?.path) {
        add(\`libraries/\${nativeArtifact.path}\`, nativeArtifact, 'native-library');
        nativeLibraries.push(\`libraries/\${safePath(nativeArtifact.path)}\`);
      } else throw new Error(\`Missing native classifier \${classifierName} for \${library.name || 'library'}\`);
    }
  }

  const unique = new Map();
  for (const file of files) {
    if (unique.has(file.path)) throw new Error(\`Duplicate Minecraft install path: \${file.path}\`);
    unique.set(file.path, file);
  }
  return {
    gameVersion: metadata.id, mainClass: metadata.mainClass || null,
    assetIndex: metadata.assetIndex?.id || null,
    javaVersion: metadata.javaVersion?.majorVersion || null,
    platform: selectedPlatform, libraries, nativeLibraries, downloads: [...unique.values()],
    warnings: [
      'The native adapter must download files, verify SHA-1, extract native archives safely and write the version JSON.',
      'Asset objects must be planned from the downloaded asset index before the game can launch.',
      'Inherited versions, logging configuration, classpath assembly and launch arguments still need native runtime handling.'
    ]
  };
}

export function createAssetObjectPlan(assetIndex) {
  if (!assetIndex || typeof assetIndex.objects !== 'object' || Array.isArray(assetIndex.objects)) throw new Error('Invalid Minecraft asset index');
  const objects = [];
  for (const [name, item] of Object.entries(assetIndex.objects)) {
    if (!item || typeof item.hash !== 'string' || !/^[a-f0-9]{40}$/i.test(item.hash) ||
        !Number.isSafeInteger(item.size) || item.size < 0) throw new Error(\`Invalid Minecraft asset metadata: \${name}\`);
    const hash = item.hash.toLowerCase();
    objects.push({
      name, path: \`assets/objects/\${hash.slice(0, 2)}/\${hash}\`,
      url: \`https://resources.download.minecraft.net/\${hash.slice(0, 2)}/\${hash}\`,
      sha1: hash, size: item.size, kind: 'asset'
    });
  }
  return objects;
}
