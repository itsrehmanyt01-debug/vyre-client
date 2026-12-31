// Conservative graphics presets keyed to physical device RAM. These tune options.txt only.
const RAM_TIERS = [2, 3, 4, 6, 8];
const COMMON = {
  renderDistance: 8, simulationDistance: 6, fancyGraphics: "false", graphicsMode: "fast",
  ao: "false", renderClouds: "false", particles: "2", biomeBlendRadius: 0,
  mipmapLevels: 0, entityShadows: "false", entityDistanceScaling: "0.5",
  maxFps: 60, enableVsync: "false"
};
const TIER_OVERRIDES = {
  2: { renderDistance: 4, simulationDistance: 3, maxFps: 30 },
  3: { renderDistance: 5, simulationDistance: 4, maxFps: 45 },
  4: { renderDistance: 6, simulationDistance: 4, maxFps: 60 },
  6: { renderDistance: 8, simulationDistance: 6, maxFps: 90 },
  8: { renderDistance: 10, simulationDistance: 8, maxFps: 120 }
};
export function getDeviceRamTiers() { return [...RAM_TIERS]; }
export function getDevicePerformanceProfile(ramGb) {
  const tier = Number(ramGb);
  if (!RAM_TIERS.includes(tier)) throw new Error("Choose a supported device RAM tier (2, 3, 4, 6 or 8 GB)");
  const reserveGb = Math.max(1, Math.ceil(tier * 0.55));
  const maxHeapMb = Math.max(512, Math.min(4096, Math.floor((tier - reserveGb) * 1024 / 256) * 256));
  return {
    ramGb: tier,
    recommendedHeapMb: maxHeapMb,
    settings: Object.fromEntries(Object.entries({ ...COMMON, ...TIER_OVERRIDES[tier] }).map(([key, value]) => [key, String(value)])),
    notes: tier <= 3
      ? "Low-memory: short render distance, minimal particles and a 30–45 FPS cap."
      : tier <= 4
        ? "Balanced: moderate render distance and conservative effects."
        : tier <= 6
          ? "Enhanced: balanced visuals with a higher FPS cap."
          : "High-memory: longer render distance; raise settings only if thermals remain stable."
  };
}
export function getPlatformPerformanceSupport({ platform, arch } = {}) {
  const p = String(platform || "").toLowerCase(), a = String(arch || "").toLowerCase();
  if (p === "android") return { nativeSettings: false, sodium: false, reason: "Android Minecraft runtime, Fabric launch and renderer integration are not connected yet." };
  if ((p === "win32" || p === "windows") && ["ia32", "x86", "x32"].includes(a)) return { nativeSettings: true, sodium: true, reason: "Desktop Java mods are eligible; validate the selected Minecraft/Java build before install." };
  if ((p === "win32" || p === "windows") && ["x64", "x86_64", "amd64"].includes(a)) return { nativeSettings: true, sodium: true, reason: "Desktop Java mods are eligible; validate the selected Minecraft/Java build before install." };
  if ((p === "linux") && ["x64", "x86_64", "amd64"].includes(a)) return { nativeSettings: true, sodium: true, reason: "Desktop Java mods are eligible; validate the selected Minecraft/Java build before install." };
  return { nativeSettings: false, sodium: false, reason: "This platform/architecture combination has not been verified." };
}
