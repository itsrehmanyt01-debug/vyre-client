const isLegacyOptionsVersion = version => { const [major, minor] = String(version).split(".").map(Number); return major === 1 && minor < 16; };
const PROFILES = {
  legacy: {
    balanced: { renderDistance: "8", fancyGraphics: "false", ao: "0", renderClouds: "false", particles: "1", mipmapLevels: "0", entityShadows: "false", maxFps: "120", enableVsync: "false" },
    maxFps: { renderDistance: "4", fancyGraphics: "false", ao: "0", renderClouds: "false", particles: "2", mipmapLevels: "0", entityShadows: "false", maxFps: "120", enableVsync: "false" },
    lowMemory: { renderDistance: "4", fancyGraphics: "false", ao: "0", renderClouds: "false", particles: "2", mipmapLevels: "0", entityShadows: "false", maxFps: "60", enableVsync: "false" }
  },
  modern: {
    balanced: { renderDistance: "8", graphicsMode: "0", ao: "false", renderClouds: "false", particles: "1", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", maxFps: "120", enableVsync: "false" },
    maxFps: { renderDistance: "4", graphicsMode: "0", ao: "false", renderClouds: "false", particles: "2", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", entityDistanceScaling: "0.5", maxFps: "120", enableVsync: "false" },
    lowMemory: { renderDistance: "4", graphicsMode: "0", ao: "false", renderClouds: "false", particles: "2", biomeBlendRadius: "0", mipmapLevels: "0", entityShadows: "false", entityDistanceScaling: "0.5", maxFps: "60", enableVsync: "false" }
  }
};
export const VANILLA_PROFILE_LABELS = [
  { id: "balanced", label: "BALANCED", description: "Moderate view distance and lighter effects." },
  { id: "maxFps", label: "MAX FPS", description: "Lower render distance and minimal visual effects." },
  { id: "lowMemory", label: "LOW MEMORY", description: "Lowest distance/effects and a capped frame rate." }
];
export function getVanillaPerformanceProfile(gameVersion, profile) {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(gameVersion || ""))) throw new Error("A stable Minecraft version is required");
  const parts = String(gameVersion).split(".").map(Number);
  const [major, minor, patch = 0] = parts;
  const legacy = isLegacyOptionsVersion(gameVersion);
  const source = (legacy ? PROFILES.legacy : PROFILES.modern)[profile];
  if (!source) throw new Error("Unknown Vanilla performance profile");
  const settings = { ...source };
  if (!legacy && (major > 1 || (major === 1 && minor >= 18))) {
    settings.simulationDistance = profile === "balanced" ? "6" : "5";
  }
  if (major === 1 && minor >= 21 && (minor > 21 || (minor === 21 && patch >= 11))) {
    delete settings.graphicsMode;
  }
  return { gameVersion, profile, settings, format: legacy ? "legacy-options" : "modern-options" };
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


const OPTIFINE_PROFILES = {
  balanced: { ofSmoothFps: "false", ofSmoothWorld: "true", ofLazyChunkLoading: "true", ofChunkUpdates: "1", ofDynamicUpdates: "false", ofAnimatedWater: "0", ofAnimatedLava: "0", ofRain: "3", ofClouds: "3", ofTrees: "1", ofDroppedItems: "1", ofConnectedTextures: "1", ofNaturalTextures: "false", ofCustomSky: "false", ofRandomEntities: "false", ofDynamicLights: "1" },
  maxFps: { ofSmoothFps: "false", ofSmoothWorld: "true", ofLazyChunkLoading: "true", ofChunkUpdates: "1", ofDynamicUpdates: "false", ofAnimatedWater: "0", ofAnimatedLava: "0", ofRain: "3", ofClouds: "3", ofTrees: "1", ofDroppedItems: "1", ofConnectedTextures: "1", ofNaturalTextures: "false", ofCustomSky: "false", ofRandomEntities: "false", ofDynamicLights: "0" },
  lowMemory: { ofSmoothFps: "false", ofSmoothWorld: "true", ofLazyChunkLoading: "true", ofChunkUpdates: "1", ofDynamicUpdates: "false", ofAnimatedWater: "0", ofAnimatedLava: "0", ofRain: "3", ofClouds: "3", ofTrees: "1", ofDroppedItems: "1", ofConnectedTextures: "1", ofNaturalTextures: "false", ofCustomSky: "false", ofRandomEntities: "false", ofDynamicLights: "0" }
};
export function getOptiFinePerformanceProfile(gameVersion, profile) {
  getVanillaPerformanceProfile(gameVersion, profile);
  const source = OPTIFINE_PROFILES[profile];
  if (!source) throw new Error("Unknown OptiFine performance profile");
  const settings = { ...source };
  return { gameVersion, profile, settings, format: "optifine-options" };
}
