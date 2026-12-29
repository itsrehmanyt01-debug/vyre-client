export const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt', 'optifine'];

export function normalizeGameVersion(version) {
  return String(version || '').trim().replace(/^Minecraft\s+/i, '');
}

export function canUseLoader({ version, loader }) {
  const v = normalizeGameVersion(version);
  const l = String(loader || 'vanilla').toLowerCase();
  if (!LOADERS.includes(l)) return false;
  if (l === 'vanilla') return true;
  // OptiFine is a separately versioned installer and is not available for every release.
  if (l === 'optifine') return /^1\.(8|9|10|11|12|13|14|15|16|17|18|19|20|21)(\.\d+)?$/.test(v);
  // Quilt's ecosystem is mostly modern; legacy compatibility must be established by metadata.
  if (l === 'quilt') return /^1\.(1[8-9]|2[0-9])/.test(v);
  if (l === 'neoforge') return /^1\.(20|21)\./.test(v);
  return true; // Final eligibility must come from the loader's official version metadata.
}
