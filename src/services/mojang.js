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
