import { createVanillaInstallPlan } from './mojang.js';
import { createGameFilesInstallPlan } from './game-files.js';
import { resolveMinecraftVersion } from './version-resolver.js';
import { applyFabricProfileToMinecraftMetadata } from './fabric-loader.js';
import { applyQuiltProfileToMinecraftMetadata } from './quilt-loader.js';

export const MINECRAFT_VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

async function readJson(url, fetchImpl, signal) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Minecraft metadata URL must use HTTPS');
  const response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Minecraft metadata request failed (${response.status})`);
  if (response.url && !/^https:\/\//i.test(response.url)) throw new Error('Minecraft metadata redirected to an insecure URL');
  return response.json();
}

async function sha1Hex(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-1 verification is unavailable in this runtime');
  const digest = await globalThis.crypto.subtle.digest('SHA-1', bytes);
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}

/**
 * Fetch and validate official Mojang metadata, resolve inherited loader metadata,
 * verify the asset index, and return a complete instance-scoped file plan.
 */
export async function prepareMinecraftInstallPlan({
  version, instanceId, platform, fabricProfile = null, quiltProfile = null, forgeProfile = null, neoforgeProfile = null, fetchImpl = fetch, signal
} = {}) {
  if (typeof version !== 'string' || !version.trim()) throw new Error('A Minecraft version ID is required');
  const manifest = await readJson(MINECRAFT_VERSION_MANIFEST_URL, fetchImpl, signal);
  if (!Array.isArray(manifest.versions)) throw new Error('Invalid official Minecraft version manifest');
  const entry = manifest.versions.find(item => item.id === version);
  if (!entry?.url || !/^https:\/\//i.test(entry.url)) throw new Error(`Minecraft version not found: ${version}`);

  const rawMetadata = await readJson(entry.url, fetchImpl, signal);
  if (rawMetadata.id !== version) throw new Error('Minecraft metadata version ID does not match the requested version');

  const resolved = await resolveMinecraftVersion(rawMetadata, async parentId => {
    const parentEntry = manifest.versions.find(item => item.id === parentId);
    if (!parentEntry?.url) throw new Error(`Minecraft parent version not found: ${parentId}`);
    const parent = await readJson(parentEntry.url, fetchImpl, signal);
    if (parent.id !== parentId) throw new Error('Minecraft parent metadata ID mismatch');
    return parent;
  });

  const asset = resolved.assetIndex;
  if (!asset?.url || !/^https:\/\//i.test(asset.url) || !/^[a-f0-9]{40}$/i.test(asset.sha1 || '') ||
      typeof asset.id !== 'string' || !asset.id) {
    throw new Error('Minecraft metadata has an invalid asset index descriptor');
  }
  const assetResponse = await fetchImpl(asset.url, { signal, headers: { Accept: 'application/json' } });
  if (!assetResponse.ok || (assetResponse.url && !/^https:\/\//i.test(assetResponse.url))) {
    throw new Error(`Minecraft asset index download failed (${assetResponse.status})`);
  }
  const bytes = await assetResponse.arrayBuffer();
  const actualHash = await sha1Hex(bytes);
  if (actualHash !== asset.sha1.toLowerCase()) throw new Error('Minecraft asset index SHA-1 verification failed');
  let assetIndex;
  try { assetIndex = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error('Minecraft asset index is not valid JSON'); }

  if ([fabricProfile, quiltProfile, forgeProfile, neoforgeProfile].filter(Boolean).length > 1) throw new Error('Only one mod loader profile can be installed at a time');
  let installMetadata = fabricProfile
    ? applyFabricProfileToMinecraftMetadata(resolved, fabricProfile)
    : quiltProfile
      ? applyQuiltProfileToMinecraftMetadata(resolved, quiltProfile)
      : resolved;
  const selectedInstallerProfile = neoforgeProfile || forgeProfile;
  if (selectedInstallerProfile) {
    if (selectedInstallerProfile.installProfileValidated !== true ||
        selectedInstallerProfile.gameVersion !== version ||
        !selectedInstallerProfile.metadata || selectedInstallerProfile.metadata.inheritsFrom !== version ||
        selectedInstallerProfile.versionId !== selectedInstallerProfile.metadata.id ||
        !Array.isArray(selectedInstallerProfile.libraries)) {
      throw new Error('Forge installer profile has not been validated for this Minecraft version');
    }
    const resolvedForgeMetadata = await resolveMinecraftVersion(selectedInstallerProfile.metadata, async parentId => {
      if (parentId === resolved.id) return resolved;
      const parentEntry = manifest.versions.find(item => item.id === parentId);
      if (!parentEntry?.url) throw new Error(`Minecraft parent version not found: ${parentId}`);
      const parent = await readJson(parentEntry.url, fetchImpl, signal);
      if (parent.id !== parentId) throw new Error('Minecraft parent metadata ID mismatch');
      return parent;
    });
    // The installed instance remains keyed by the selected Minecraft game version;
    // Forge's loader version is represented by mainClass/libraries/arguments.
    installMetadata = { ...resolvedForgeMetadata, id: version };
  }
  const vanillaPlan = createVanillaInstallPlan(installMetadata, platform);
  const installPlan = createGameFilesInstallPlan({
    instanceId, metadata: installMetadata, installPlan: vanillaPlan, assetIndex
  });
  return {
    metadata: installMetadata,
    assetIndex,
    vanillaPlan,
    installPlan,
    verified: { assetIndex: true, fileMetadata: true, fabricLibraries: fabricProfile ? true : null, quiltLibraries: quiltProfile ? true : null, forgeLibraries: forgeProfile ? true : null, neoforgeLibraries: neoforgeProfile ? true : null }
  };
}
