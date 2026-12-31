import test from 'node:test';
import assert from 'node:assert/strict';
import {getRamDeviceProfile,getRamProfileById} from './ram-device-profiles.js';
test('maps 2GB through 8GB devices to conservative game memory recommendations',()=>{assert.deepEqual([2048,3072,4096,6144,8192].map(n=>getRamDeviceProfile(n).gameRamMb),[768,1024,1536,2048,3072]);});
test('caps unknown intermediate device RAM at the lower supported tier',()=>{assert.equal(getRamDeviceProfile(5120).id,'4gb');});
test('rejects invalid RAM and unknown profile ids',()=>{assert.throws(()=>getRamDeviceProfile(0),/at least 1 GB/);assert.throws(()=>getRamProfileById('16gb'),/Unknown RAM profile/);});
