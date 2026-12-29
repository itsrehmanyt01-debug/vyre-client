const LEGACY = /^1\.(?:8\.9|9(?:\.4)?|10(?:\.2)?|11(?:\.2)?|12(?:\.2)?)$/;
const PROFILES = {
  legacy: {
    balanced: { renderDistance: "8", fancyGraphics: "false", ao: "false", clouds: "false", particles: "1", mipmapLevels: "0", entityShadows: "false", maxFps: "120", vsync: "false" },
    maxFps: { renderDistance: "4", fancyGraphics: "false", ao: "false", clouds: "false", particles: "0", mipmapLevels: "0", entityShadows: "false", maxFps: "120", vsync: "false" },
    lowMemory: { renderDistance: "4", fancyGraphics: "false", ao: "false", clouds: "false", particles: "0", mipmapLevels: "0", entityShadows: "false", maxFps: "60", vsync: "false" }
  },
  modern: {
    balanced: { renderDistance: "8", simulationDistance: "6", graphics: "fast", ao: "false", clouds: "off", particles: "decreased", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", maxFps: "120", vsync: "false" },
    maxFps: { renderDistance: "4", simulationDistance: "4", graphics: "fast", ao: "false", clouds: "off", particles: "minimal", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", entityDistanceScaling: "0.5", maxFps: "120", vsync: "false" },
    lowMemory: { renderDistance: "4", simulationDistance: "4", graphics: "fast", ao: "false", clouds: "off", particles: "minimal", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", entityDistanceScaling: "0.5", maxFps: "60", vsync: "false" }
  }
};
export const VANILLA_PROFILE_LABELS = [
  { id: "balanced", label: "BALANCED", description: "Moderate view distance and lighter effects." },
  { id: "maxFps", label: "MAX FPS", description: "Lower render distance and minimal visual effects." },
  { id: "lowMemory", label: "LOW MEMORY", description: "Lowest distance/effects and a capped frame rate." }
];
export function getVanillaPerformanceProfile(gameVersion, profile) {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(gameVersion || ""))) throw new Error("A stable Minecraft version is required");
  const settings = (LEGACY.test(gameVersion) ? PROFILES.legacy : PROFILES.modern)[profile];
  if (!settings) throw new Error("Unknown Vanilla performance profile");
  return { gameVersion, profile, settings: { ...settings }, format: LEGACY.test(gameVersion) ? "legacy-options" : "modern-options" };
}
export function getOptiFineInstallInfo(gameVersion) {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(gameVersion || ""))) throw new Error("A stable Minecraft version is required");
  return {
    gameVersion,
    downloadsUrl: "https://optifine.net/downloads",
    source: "official-optifine-site",
    automaticInstall: false,
    note: "OptiFine releases and installer links are published on the official downloads page. VYRE does not scrape ad redirects or execute an unverified installer JAR."
  };
}
