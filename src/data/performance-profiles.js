// Profiles are selection presets only. Exact version/loader availability is still checked against Modrinth.
const PROFILES = {
  fabric: {
    balanced: ['sodium','lithium','ferrite-core','immediatelyfast','entityculling'],
    maxFps: ['sodium','lithium','ferrite-core','immediatelyfast','entityculling','modernfix','moreculling','noisium','krypton','enhanced-block-entities','c2me-fabric'],
    lowMemory: ['sodium','ferrite-core','modernfix','entityculling','dynamic-fps']
  },
  quilt: {
    balanced: ['sodium','lithium','ferrite-core','immediatelyfast','entityculling'],
    maxFps: ['sodium','lithium','ferrite-core','immediatelyfast','entityculling','modernfix','moreculling','noisium','krypton','c2me-fabric'],
    lowMemory: ['sodium','ferrite-core','modernfix','entityculling']
  },
  forge: {
    balanced: ['embeddium','ferrite-core','entityculling','modernfix'],
    maxFps: ['embeddium','ferrite-core','immediatelyfast','entityculling','modernfix','clumps'],
    lowMemory: ['embeddium','ferrite-core','modernfix','clumps','dynamic-fps']
  },
  neoforge: {
    balanced: ['embeddium','ferrite-core','entityculling','modernfix'],
    maxFps: ['embeddium','ferrite-core','immediatelyfast','entityculling','modernfix','clumps'],
    lowMemory: ['embeddium','ferrite-core','modernfix','clumps','dynamic-fps']
  }
};
export const PERFORMANCE_PROFILE_LABELS = [
  { id: 'balanced', label: 'BALANCED' },
  { id: 'maxFps', label: 'MAX FPS' },
  { id: 'lowMemory', label: 'LOW MEMORY' }
];
export function getPerformanceProfileSlugs(loader, profile) {
  const key = String(loader || '').toLowerCase();
  const selected = PROFILES[key]?.[profile];
  if (!selected) return [];
  return [...selected];
}
