import path from "node:path";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";

const ALLOWED_KEYS = new Set([
  "renderDistance", "simulationDistance", "fancyGraphics", "graphicsMode", "ao", "renderClouds",
  "particles", "biomeBlendRadius", "mipmapLevels", "entityShadows", "entityDistanceScaling",
  "maxFps", "enableVsync"
]);
const VALUE = /^[A-Za-z0-9._-]{1,32}$/;
export async function applyVanillaPerformanceProfile({ instanceDirectory, settings } = {}) {
  if (typeof instanceDirectory !== "string" || !path.isAbsolute(instanceDirectory) ||
      !settings || typeof settings !== "object" || Array.isArray(settings) ||
      !Object.keys(settings).length || Object.keys(settings).length > 32) {
    throw new Error("A managed instance directory and bounded Vanilla settings are required");
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!ALLOWED_KEYS.has(key) || typeof value !== "string" || !VALUE.test(value)) {
      throw new Error("Unsupported or unsafe Minecraft option: " + key);
    }
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error("Minecraft instance must be a real directory");
  const target = path.join(root, "options.txt");
  let current = "";
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error("Minecraft options file is unsafe");
    current = await readFile(target, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const lines = current.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const seen = new Set();
  const outputLines = [];
  for (const line of lines) {
    const split = line.indexOf(":");
    if (split > 0) {
      const key = line.slice(0, split);
      if (Object.hasOwn(settings, key)) {
        if (!seen.has(key)) outputLines.push(key + ":" + settings[key]);
        seen.add(key);
        continue;
      }
    }
    outputLines.push(line);
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!seen.has(key)) outputLines.push(key + ":" + value);
  }
  const output = outputLines.join("\n") + "\n";
  const temp = path.join(root, ".options.txt.vyre-" + process.pid + ".tmp");
  await writeFile(temp, output, { flag: "wx", mode: 0o600 });
  try { await rename(temp, target); }
  catch (error) { await rm(temp, { force: true }); throw error; }
  return { saved: true, path: target, updated: Object.keys(settings).length };
}


const OPTIFINE_KEYS = new Set([
  "ofSmoothFps", "ofSmoothWorld", "ofLazyChunkLoading", "ofChunkUpdates", "ofDynamicUpdates",
  "ofAnimatedWater", "ofAnimatedLava", "ofRain", "ofClouds", "ofTrees", "ofDroppedItems",
  "ofConnectedTextures", "ofNaturalTextures", "ofCustomSky", "ofRandomEntities", "ofDynamicLights"
]);

/** Apply OptiFine-only options without modifying Minecraft's vanilla options.txt. */
export async function applyOptiFinePerformanceProfile({ instanceDirectory, settings } = {}) {
  if (typeof instanceDirectory !== "string" || !path.isAbsolute(instanceDirectory) ||
      !settings || typeof settings !== "object" || Array.isArray(settings) ||
      !Object.keys(settings).length || Object.keys(settings).length > 32) {
    throw new Error("A managed instance directory and bounded OptiFine settings are required");
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!OPTIFINE_KEYS.has(key) || typeof value !== "string" || !VALUE.test(value)) {
      throw new Error("Unsupported or unsafe OptiFine option: " + key);
    }
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error("Minecraft instance must be a real directory");
  const target = path.join(root, "optionsof.txt");
  let current = "";
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error("OptiFine options file is unsafe");
    current = await readFile(target, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const lines = current.split(/\\r?\\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  const seen = new Set();
  const outputLines = [];
  for (const line of lines) {
    const split = line.indexOf(":");
    if (split > 0) {
      const key = line.slice(0, split);
      if (Object.hasOwn(settings, key)) {
        if (!seen.has(key)) outputLines.push(key + ":" + settings[key]);
        seen.add(key);
        continue;
      }
    }
    outputLines.push(line);
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!seen.has(key)) outputLines.push(key + ":" + value);
  }
  const output = outputLines.join("\\n") + "\\n";
  const temp = path.join(root, ".optionsof.txt.vyre-" + process.pid + ".tmp");
  await writeFile(temp, output, { flag: "wx", mode: 0o600 });
  try { await rename(temp, target); }
  catch (error) { await rm(temp, { force: true }); throw error; }
  return { saved: true, path: target, updated: Object.keys(settings).length };
}
