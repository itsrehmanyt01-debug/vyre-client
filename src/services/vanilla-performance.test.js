import test from "node:test";
import assert from "node:assert/strict";
import { getVanillaPerformanceProfile, getOptiFinePerformanceProfile, getOptiFineInstallInfo } from "./vanilla-performance.js";

test("legacy Vanilla profiles use legacy options keys and do not inject modern-only keys", () => {
  const plan = getVanillaPerformanceProfile("1.8.9", "maxFps");
  assert.equal(plan.format, "legacy-options");
  assert.equal(plan.settings.fancyGraphics, "false");
  assert.equal(plan.settings.ao, "0");
  assert.equal(plan.settings.renderClouds, "false");
  assert.equal(plan.settings.particles, "2");
  assert.equal(plan.settings.enableVsync, "false");
  assert.equal(plan.settings.renderDistance, "4");
  assert.equal("graphicsMode" in plan.settings, false);
  assert.equal("simulationDistance" in plan.settings, false);
});
test("modern Vanilla profiles use modern options keys", () => {
  const plan = getVanillaPerformanceProfile("1.21.4", "lowMemory");
  assert.equal(plan.format, "modern-options");
  assert.equal(plan.settings.graphicsMode, "0");
  assert.equal(plan.settings.simulationDistance, "5");
  assert.equal(plan.settings.particles, "2");
  assert.equal(plan.settings.renderClouds, "false");
  assert.equal(plan.settings.enableVsync, "false");
  assert.equal("fancyGraphics" in plan.settings, false);
});
test("profiles return defensive settings copies and reject invalid input", () => {
  const plan = getVanillaPerformanceProfile("1.20.1", "balanced");
  plan.settings.renderDistance = "99";
  assert.equal(getVanillaPerformanceProfile("1.20.1", "balanced").settings.renderDistance, "8");
  assert.throws(() => getVanillaPerformanceProfile("../bad", "balanced"), /stable Minecraft version/);
  assert.throws(() => getVanillaPerformanceProfile("1.20.1", "unknown"), /Unknown/);
});
test("OptiFine points only to the official downloads page and never claims auto-install", () => {
  const info = getOptiFineInstallInfo("1.8.9");
  assert.equal(info.downloadsUrl, "https://optifine.net/downloads");
  assert.equal(info.automaticInstall, false);
});

test("modern 1.21.11+ avoids the replaced graphicsMode option key", () => {
  const plan = getVanillaPerformanceProfile("1.21.11", "maxFps");
  assert.equal("graphicsMode" in plan.settings, false);
  assert.equal(plan.settings.simulationDistance, "5");
});


test("OptiFine profiles target optionsof.txt settings separately from vanilla options", () => {
  const balanced = getOptiFinePerformanceProfile("1.20.1", "balanced");
  const maxFps = getOptiFinePerformanceProfile("1.20.1", "maxFps");
  assert.equal(balanced.format, "optifine-options");
  assert.equal(balanced.settings.ofSmoothWorld, "true");
  assert.equal(balanced.settings.ofDynamicLights, "1");
  assert.equal(maxFps.settings.ofDynamicLights, "0");
  assert.equal("renderDistance" in balanced.settings, false);
  balanced.settings.ofDynamicLights = "99";
  assert.equal(getOptiFinePerformanceProfile("1.20.1", "balanced").settings.ofDynamicLights, "1");
  assert.throws(() => getOptiFinePerformanceProfile("bad", "balanced"), /stable Minecraft version/);
  assert.throws(() => getOptiFinePerformanceProfile("1.20.1", "missing"), /Unknown/);
});
