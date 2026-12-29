// Curated starter catalog. Availability is resolved against Modrinth at install time;
// never blindly install a project across incompatible Minecraft versions/loaders.
export const PERFORMANCE_PRESETS = {
  fabric: [
    { slug: 'sodium', name: 'Sodium', purpose: 'Rendering optimization', required: true, loaders: ['fabric', 'quilt'] },
    { slug: 'lithium', name: 'Lithium', purpose: 'Game logic optimization', required: false, loaders: ['fabric', 'quilt'] },
    { slug: 'ferrite-core', name: 'FerriteCore', purpose: 'Memory usage reduction', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'immediatelyfast', name: 'ImmediatelyFast', purpose: 'Immediate rendering optimizations', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'entityculling', name: 'Entity Culling', purpose: 'Skip hidden entity rendering', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'modernfix', name: 'ModernFix', purpose: 'Performance and memory improvements', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'indium', name: 'Indium', purpose: 'Rendering API compatibility for supported Sodium generations', required: false, loaders: ['fabric'] }
  ],
  forge: [
    { slug: 'embeddium', name: 'Embeddium', purpose: 'Rendering optimization', required: true, loaders: ['forge', 'neoforge'] },
    { slug: 'ferrite-core', name: 'FerriteCore', purpose: 'Memory usage reduction', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'entityculling', name: 'Entity Culling', purpose: 'Skip hidden entity rendering', required: false, loaders: ['fabric', 'forge', 'neoforge'] },
    { slug: 'modernfix', name: 'ModernFix', purpose: 'Performance and memory improvements', required: false, loaders: ['fabric', 'forge', 'neoforge'] }
  ],
  legacy189: [
    { slug: 'optifine', name: 'OptiFine', purpose: 'Legacy 1.8.9 graphics optimization', required: false, loaders: ['vanilla'] }
  ]
};

export function getSuggestedMods({ version, loader }) {
  const major = String(version);
  if (major === '1.8.9') return PERFORMANCE_PRESETS.legacy189;
  if (loader === 'fabric' || loader === 'quilt') return PERFORMANCE_PRESETS.fabric;
  if (loader === 'forge' || loader === 'neoforge') return PERFORMANCE_PRESETS.forge;
  return [];
}
