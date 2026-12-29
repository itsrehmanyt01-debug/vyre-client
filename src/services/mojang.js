const META = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

async function json(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Minecraft metadata request failed (${response.status})`);
  return response.json();
}

export async function getMinecraftManifest({ signal } = {}) {
  const response = await fetch(META, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Minecraft manifest request failed (${response.status})`);
  return response.json();
}

export async function getMinecraftVersion(versionOrUrl, manifest) {
  const entry = /^https?:\/\//i.test(versionOrUrl)
    ? { url: versionOrUrl }
    : manifest?.versions?.find(item => item.id === versionOrUrl);
  if (!entry?.url) throw new Error('Minecraft version was not found in the official manifest');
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

/**
 * Produces a verified download plan. A native host must execute it, verify SHA-1,
 * apply Mojang OS/architecture rules, install natives/assets and launch Java.
 * This browser module intentionally does not write files or execute processes.
 */
export function createVanillaInstallPlan(metadata) {
  if (!metadata?.id || !metadata.downloads?.client?.url || !metadata.downloads.client.sha1) {
    throw new Error('Invalid Minecraft version metadata');
  }
  const files = [];
  const add = (path, download) => {
    if (!download?.url || !download?.sha1) return;
    files.push({
      path: safePath(path),
      url: download.url,
      sha1: download.sha1,
      size: Number.isFinite(download.size) ? download.size : null
    });
  };

  add(`versions/${metadata.id}/${metadata.id}.jar`, metadata.downloads.client);
  if (metadata.assetIndex?.url && metadata.assetIndex?.sha1) {
    add(`assets/indexes/${metadata.assetIndex.id}.json`, metadata.assetIndex);
  }
  for (const library of metadata.libraries || []) {
    const artifact = library.downloads?.artifact;
    if (artifact?.path) add(`libraries/${artifact.path}`, artifact);
  }

  const unique = new Map(files.map(file => [file.path, file]));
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
