import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { applyVanillaPerformanceProfile, applyOptiFinePerformanceProfile } from "./native-options.js";

test("applies only selected vanilla options and preserves unrelated existing settings", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-options-"));
  try {
    await writeFile(path.join(root, "options.txt"), "sound:0.5\nkey_key.attack:key.mouse.left\nrenderDistance:16\ncustomSetting:keep\n");
    const result = await applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { renderDistance: "4", renderClouds: "false" } });
    const content = await readFile(path.join(root, "options.txt"), "utf8");
    assert.equal(result.updated, 2);
    assert.match(content, /renderDistance:4/);
    assert.match(content, /customSetting:keep/);
    assert.match(content, /key_key\.attack:key\.mouse\.left/);
    assert.match(content, /renderClouds:false/);
    assert.doesNotMatch(content, /renderDistance:16/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects unknown vanilla option keys and symlinked options files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-options-"));
  try {
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { "launchCommand": "bad" } }), /Unsupported or unsafe/);
    const external = path.join(root, "external.txt");
    await writeFile(external, "renderDistance:12\n");
    await symlink(external, path.join(root, "options.txt"));
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { renderDistance: "4" } }), /options file is unsafe/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects malformed vanilla profile values", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-options-"));
  try {
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { renderDistance: "../escape" } }), /Unsupported or unsafe/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("writes OptiFine-only optionsof.txt and preserves existing OptiFine settings", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-optifine-options-"));
  try {
    await writeFile(path.join(root, "optionsof.txt"), "ofSmoothFps:true\nofCustomSky:true\nofOtherOption:keep\n");
    const result = await applyOptiFinePerformanceProfile({ instanceDirectory: root, settings: { ofSmoothFps: "false", ofDynamicLights: "0" } });
    const content = await readFile(path.join(root, "optionsof.txt"), "utf8");
    assert.equal(result.updated, 2);
    assert.match(content, /ofSmoothFps:false/);
    assert.match(content, /ofDynamicLights:0/);
    assert.match(content, /ofOtherOption:keep/);
    assert.doesNotMatch(content, /ofSmoothFps:true/);
    await assert.rejects(readFile(path.join(root, "options.txt"), "utf8"), { code: "ENOENT" });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects unknown OptiFine keys and symlinked optionsof file", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-optifine-options-"));
  try {
    await assert.rejects(applyOptiFinePerformanceProfile({ instanceDirectory: root, settings: { arbitrary: "true" } }), /Unsupported or unsafe OptiFine option/);
    const external = path.join(root, "external.txt");
    await writeFile(external, "ofSmoothFps:true\n");
    await symlink(external, path.join(root, "optionsof.txt"));
    await assert.rejects(applyOptiFinePerformanceProfile({ instanceDirectory: root, settings: { ofSmoothFps: "false" } }), /OptiFine options file is unsafe/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
