import test from "node:test";
import assert from "node:assert/strict";
import { getDeviceRamTiers, getDevicePerformanceProfile, getPlatformPerformanceSupport } from "./device-performance-profiles.js";
test("offers only the requested 2–8 GB RAM tiers",()=>assert.deepEqual(getDeviceRamTiers(),[2,3,4,6,8]));
test("low RAM gets a conservative graphics profile and bounded heap",()=>{
 const p=getDevicePerformanceProfile(2);assert.equal(p.settings.renderDistance,"4");assert.equal(p.settings.maxFps,"30");assert.ok(p.recommendedHeapMb<=1024);
});
test("higher RAM tier receives higher render and FPS ceilings",()=>{
 const low=getDevicePerformanceProfile(2),high=getDevicePerformanceProfile(8);
 assert.ok(Number(high.settings.renderDistance)>Number(low.settings.renderDistance));
 assert.ok(Number(high.settings.maxFps)>Number(low.settings.maxFps));
});
test("rejects unsupported RAM tiers",()=>assert.throws(()=>getDevicePerformanceProfile(5),/RAM tier/));
test("does not advertise Sodium or native settings on Android",()=>{
 const p=getPlatformPerformanceSupport({platform:"android",arch:"arm64-v8a"});assert.equal(p.sodium,false);assert.equal(p.nativeSettings,false);
});
test("desktop x86/x64 and Linux x64 are eligible for compatibility checks",()=>{
 for(const [platform,arch] of [["win32","ia32"],["win32","x64"],["linux","x64"]])assert.equal(getPlatformPerformanceSupport({platform,arch}).sodium,true);
});
