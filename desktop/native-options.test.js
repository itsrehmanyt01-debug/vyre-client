import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { applyVanillaPerformanceProfile } from "./native-options.js";

test("applies only selected options and preserves unrelated existing settings", async () => {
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
test("rejects unknown option keys and symlinked options files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-options-"));
  try {
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { "launchCommand": "bad" } }), /Unsupported or unsafe/);
    const external = path.join(root, "external.txt");
    await writeFile(external, "renderDistance:12\n");
    await symlink(external, path.join(root, "options.txt"));
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { renderDistance: "4" } }), /options file is unsafe/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects malformed profile values", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "vyre-options-"));
  try {
    await assert.rejects(applyVanillaPerformanceProfile({ instanceDirectory: root, settings: { renderDistance: "../escape" } }), /Unsupported or unsafe/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
