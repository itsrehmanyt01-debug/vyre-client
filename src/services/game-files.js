import { createAssetObjectPlan } from './mojang.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;

function validateInstanceId(value) {
  if (typeof value !== 'string' || !SAFE_ID.test(value) || value === '.' || value === '..') {
    throw new Error('Invalid Minecraft instance identifier');
  }
  return value;
}

/**
 * Combine the official client/library plan with content-addressed asset objects.
 * All native install entries must have an exact byte size and SHA-1 digest.
 */
export function createGameFilesInstallPlan({ instanceId, metadata, installPlan, assetIndex }) {
  const id = validateInstanceId(instanceId);
  if (!metadata?.id || metadata.id !== installPlan?.gameVersion ||
      !Array.isArray(installPlan.downloads) || !assetIndex || typeof assetIndex !== 'object') {
    throw new Error('A matching Minecraft version, install plan and asset index are required');
  }
  const assets = createAssetObjectPlan(assetIndex);
  const downloads = [...installPlan.downloads, ...assets];
  const seen = new Set();
  for (const file of downloads) {
    if (typeof file.path !== 'string' || !file.path || file.path.startsWith('/') ||
        file.path.includes('\\\\') || file.path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Unsafe Minecraft game file path');
    }
    if (!/^https:\/\//i.test(file.url || '') || !/^[a-f0-9]{40}$/i.test(file.sha1 || '') ||
        !Number.isSafeInteger(file.size) || file.size < 0) {
      throw new Error(`Minecraft file is missing verified HTTPS, SHA-1 or size metadata: ${file.path}`);
    }
    if (seen.has(file.path)) throw new Error(`Duplicate Minecraft game file path: ${file.path}`);
    seen.add(file.path);
  }
  return {
    instanceId: id,
    gameVersion: metadata.id,
    assetIndex: installPlan.assetIndex,
    root: `instances/${id}`,
    files: downloads.map(file => ({
      type: 'file', path: file.path, url: file.url,
      sha1: file.sha1.toLowerCase(), size: file.size,
      executable: false, kind: file.kind || 'asset'
    })),
    fileCount: downloads.length,
    totalBytes: downloads.reduce((total, file) => total + file.size, 0)
  };
}
