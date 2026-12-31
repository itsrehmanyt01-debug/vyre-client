import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePerformanceInstallPlan} from './performance-engine.js';
const hash='a'.repeat(128);
const file=(filename='mod.jar')=>({primary:true,filename,url:'https://cdn.modrinth.com/data/test/'+filename,size:42,hashes:{sha512:hash}});
const version=(id,project_id,extra={})=>({id,project_id,game_versions:['1.20.1'],loaders:['fabric'],files:[file()],dependencies:[],...extra});
test('resolves exact game version and loader with SHA-512 and byte size',async()=>{const plan=await resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',selectedProjects:[{slug:'sodium',name:'Sodium'}],getProjectVersions:async()=>[version('sodium-v','sodium')],getVersion:async()=>null});assert.equal(plan.files.length,1);assert.equal(plan.files[0].sha512,hash);assert.equal(plan.totalBytes,42);assert.equal(plan.requiresConfirmation,true);});
test('includes required dependencies recursively',async()=>{const root=version('root-v','root',{dependencies:[{dependency_type:'required',project_id:'dep'}]});const dep=version('dep-v','dep',{files:[file('dependency.jar')]});const plan=await resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',selectedProjects:[{slug:'root',name:'Root'}],getProjectVersions:async id=>id==='root'?[root]:[dep],getVersion:async()=>null});assert.deepEqual(plan.files.map(x=>x.versionId),['dep-v','root-v']);});
test('rejects unsupported loader and unverifiable files',async()=>{await assert.rejects(()=>resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'vanilla',selectedProjects:[{slug:'x',name:'X'}],getProjectVersions:async()=>[],getVersion:async()=>null}),/not available/);await assert.rejects(()=>resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',selectedProjects:[{slug:'x',name:'X'}],getProjectVersions:async()=>[version('bad','x',{files:[{...file(),hashes:{sha512:'bad'}}]})],getVersion:async()=>null}),/unsafe or unverifiable/);});
test('rejects explicitly incompatible selected projects',async()=>{
 const sodium=version('sodium-v','sodium',{dependencies:[{dependency_type:'incompatible',project_id:'badmod'}]});
 const bad=version('bad-v','badmod',{files:[file('badmod.jar')]});
 await assert.rejects(()=>resolvePerformanceInstallPlan({
  gameVersion:'1.20.1',loader:'fabric',selectedProjects:[{slug:'sodium',name:'Sodium'},{slug:'badmod',name:'Bad Mod'}],
  getProjectVersions:async id=>id==='sodium'?[sodium]:[bad],getVersion:async()=>null
 }),/incompatible dependency/);
});
test('rejects nested or hidden mod filenames before download',async()=>{
 const unsafe=version('unsafe-v','unsafe',{files:[file('../escape.jar')]});
 await assert.rejects(()=>resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',selectedProjects:[{slug:'unsafe',name:'Unsafe'}],getProjectVersions:async()=>[unsafe],getVersion:async()=>null}),/unsafe or unverifiable/);
});

test('rejects Android mod installation until the Android game runtime is connected',async()=>{
 await assert.rejects(()=>resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',targetPlatform:'android',architecture:'arm64',selectedProjects:[{slug:'sodium',name:'Sodium'}],getProjectVersions:async()=>[version('sodium-v','sodium')],getVersion:async()=>null}),/Android Minecraft runtime and renderer are not connected/);
});
test('rejects unsupported platform and architecture combinations',async()=>{
 await assert.rejects(()=>resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',targetPlatform:'windows',architecture:'arm64',selectedProjects:[{slug:'sodium',name:'Sodium'}],getProjectVersions:async()=>[version('sodium-v','sodium')],getVersion:async()=>null}),/Unsupported performance target/);
});
test('includes target platform and architecture in verified desktop plans',async()=>{
 const plan=await resolvePerformanceInstallPlan({gameVersion:'1.20.1',loader:'fabric',targetPlatform:'linux',architecture:'x64',selectedProjects:[{slug:'sodium',name:'Sodium'}],getProjectVersions:async()=>[version('sodium-v','sodium')],getVersion:async()=>null});
 assert.equal(plan.targetPlatform,'linux');assert.equal(plan.architecture,'x64');
});
