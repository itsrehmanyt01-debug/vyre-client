// Curated recommendations are never assumed compatible: Modrinth is queried for the exact version + loader.
export const PERFORMANCE_PRESETS = {
  fabric: [
    ['sodium','Sodium','Rendering optimization',true], ['lithium','Lithium','Game logic and tick optimization'],
    ['ferrite-core','FerriteCore','Memory usage reduction'], ['immediatelyfast','ImmediatelyFast','Immediate-mode rendering optimization'],
    ['entityculling','Entity Culling','Skip hidden entity rendering'], ['modernfix','ModernFix','Performance, memory and loading improvements'],
    ['moreculling','More Culling','Cull faces and block entities that cannot be seen'], ['noisium','Noisium','World-generation performance'],
    ['krypton','Krypton','Network stack optimization'], ['enhanced-block-entities','Enhanced Block Entities','Block-entity rendering optimization'],
    ['c2me-fabric','C2ME','Parallel chunk generation and loading'], ['dynamic-fps','Dynamic FPS','Reduce resource use while unfocused']
  ],
  quilt: [
    ['sodium','Sodium','Rendering optimization',true], ['lithium','Lithium','Game logic and tick optimization'],
    ['ferrite-core','FerriteCore','Memory usage reduction'], ['immediatelyfast','ImmediatelyFast','Immediate-mode rendering optimization'],
    ['entityculling','Entity Culling','Skip hidden entity rendering'], ['modernfix','ModernFix','Performance, memory and loading improvements'],
    ['moreculling','More Culling','Cull faces and block entities that cannot be seen'], ['noisium','Noisium','World-generation performance'],
    ['krypton','Krypton','Network stack optimization'], ['c2me-fabric','C2ME','Parallel chunk generation and loading']
  ],
  forge: [
    ['embeddium','Embeddium','Rendering optimization',true], ['ferrite-core','FerriteCore','Memory usage reduction'],
    ['immediatelyfast','ImmediatelyFast','Immediate-mode rendering optimization'], ['entityculling','Entity Culling','Skip hidden entity rendering'],
    ['modernfix','ModernFix','Performance, memory and loading improvements'], ['clumps','Clumps','Combine XP orbs to reduce entity load'],
    ['dynamic-fps','Dynamic FPS','Reduce resource use while unfocused']
  ],
  neoforge: [
    ['embeddium','Embeddium','Rendering optimization',true], ['ferrite-core','FerriteCore','Memory usage reduction'],
    ['immediatelyfast','ImmediatelyFast','Immediate-mode rendering optimization'], ['entityculling','Entity Culling','Skip hidden entity rendering'],
    ['modernfix','ModernFix','Performance, memory and loading improvements'], ['clumps','Clumps','Combine XP orbs to reduce entity load'],
    ['dynamic-fps','Dynamic FPS','Reduce resource use while unfocused']
  ]
};
export function getSuggestedMods({ version, loader }) {
  const key = String(loader || '').toLowerCase();
  const legacy = /^1\.(?:8\.9|10\.2|11\.2|12\.2)$/.test(String(version || ''));
  const selected = legacy && key === 'forge'
    ? [['foamfix','FoamFix','Legacy memory optimization for Forge',true]]
    : (PERFORMANCE_PRESETS[key] || []);
  return selected.map(([slug,name,purpose,required=false]) => ({slug,name,purpose,required,loaders:[key],gameVersion:String(version)}));
}