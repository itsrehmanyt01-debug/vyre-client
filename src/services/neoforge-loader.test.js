import test from 'node:test';
import assert from 'node:assert/strict';
import {getNeoForgeVersions,createNeoForgeInstallerDescriptor,resolveNeoForgeInstallerIntegrity,createNeoForgeInstallerFilePlan,parseNeoForgeInstallerProfile} from './neoforge-loader.js';
import {createForgeProcessorPlan} from './forge-processors.js';

test('filters official NeoForge versions for the selected Minecraft version',async()=>{
 const fetchImpl=async()=>new Response(JSON.stringify(['21.1.172','21.1.171','20.4.237','20.2.99']),{status:200,headers:{'content-type':'application/json'}});
 const rows=await getNeoForgeVersions('1.21.1',{fetchImpl});
 assert.deepEqual(rows.map(row=>row.neoForgeVersion),['21.1.171','21.1.172']);
});
test('uses legacy Forge-named NeoForge Maven coordinate for Minecraft 1.20.1',()=>{
 const descriptor=createNeoForgeInstallerDescriptor('1.20.1','1.20.1-47.1.106');
 assert.ok(descriptor.url.includes('/net/neoforged/forge/1.20.1-47.1.106/forge-1.20.1-47.1.106-installer.jar'));
});
test('resolves exact installer size and SHA-1 and creates a managed file plan',async()=>{
 const descriptor=createNeoForgeInstallerDescriptor('1.21.1','21.1.172');
 const fetchImpl=async(url,options)=>options.method==='HEAD'
  ?new Response(null,{status:200,headers:{'content-length':'1234'}})
  :new Response('0123456789abcdef0123456789abcdef01234567',{status:200});
 const integrity=await resolveNeoForgeInstallerIntegrity('1.21.1','21.1.172',{fetchImpl});
 const plan=createNeoForgeInstallerFilePlan(integrity,{instanceId:'default'});
 assert.equal(plan.files[0].size,1234);assert.equal(plan.files[0].sha1,'0123456789abcdef0123456789abcdef01234567');
});
test('validates NeoForge installer profile and marks processors non-executable',()=>{
 const metadata={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[{name:'net.neoforged:neoforge:21.1.172',downloads:{artifact:{path:'net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',url:'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',sha1:'a'.repeat(40),size:10}}}]};
 const result=parseNeoForgeInstallerProfile({installProfile:{minecraft:'1.21.1',processors:[{jar:'net.neoforged:installertools:2.1.2',args:['--task']} ]},versionMetadata:metadata,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'});
 assert.equal(result.installProfileValidated,true);assert.equal(result.requiresProcessors,true);assert.equal(result.processors[0].executionEnabled,false);
});
test('rejects cross-origin libraries and wrong game inheritance',()=>{
 const metadata={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[{name:'net.neoforged:neoforge:21.1.172',downloads:{artifact:{path:'x.jar',url:'https://evil.example/x.jar',sha1:'a'.repeat(40),size:10}}}]};
 assert.throws(()=>parseNeoForgeInstallerProfile({installProfile:{minecraft:'1.21.1'},versionMetadata:metadata,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'}),/integrity metadata/);
 assert.throws(()=>parseNeoForgeInstallerProfile({installProfile:{minecraft:'1.21.1'},versionMetadata:{...metadata,inheritsFrom:'1.20.4'},gameVersion:'1.21.1',neoForgeVersion:'21.1.172'}),/inherit/);
});

test('rejects NeoForge metadata for another loader build and mismatched artifact URL paths',()=>{
 const base={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[{name:'net.neoforged:neoforge:21.1.172',downloads:{artifact:{path:'net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',url:'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.172/wrong.jar',sha1:'a'.repeat(40),size:10}}}]};
 const profile={minecraft:'1.21.1'};
 assert.throws(()=>parseNeoForgeInstallerProfile({installProfile:profile,versionMetadata:{...base,id:'1.21.1-neoforge-21.1.171'},gameVersion:'1.21.1',neoForgeVersion:'21.1.172'}),/does not match/);
 assert.throws(()=>parseNeoForgeInstallerProfile({installProfile:profile,versionMetadata:base,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'}),/integrity metadata/);
});


test('normalizes NeoForge processor data, sides, classpath and tool-library metadata for shared planning',()=>{
 const metadata={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[{name:'net.neoforged:neoforge:21.1.172',downloads:{artifact:{path:'net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',url:'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.172/neoforge-21.1.172-universal.jar',sha1:'a'.repeat(40),size:10}}}]};
 const profile=parseNeoForgeInstallerProfile({installProfile:{
  minecraft:'1.21.1',
  data:{CLIENT_JAR:['client','{ROOT}/versions/1.21.1/client.jar'],SERVER_JAR:['server','{ROOT}/server.jar']},
  libraries:[{name:'net.neoforged:installertools:2.1.2',downloads:{artifact:{path:'net/neoforged/installertools/2.1.2/installertools-2.1.2.jar',url:'https://maven.neoforged.net/releases/net/neoforged/installertools/2.1.2/installertools-2.1.2.jar',sha1:'b'.repeat(40),size:20}}}],
  processors:[{jar:'net.neoforged:installertools:2.1.2',sides:['client'],classpath:['net.neoforged:installertools:2.1.2'],args:['--task','MCP_DATA','--input','{CLIENT_JAR}','--side','{SIDE}']}]
 },versionMetadata:metadata,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'});
 assert.deepEqual(profile.data,{CLIENT_JAR:{side:'client',value:'{ROOT}/versions/1.21.1/client.jar'},SERVER_JAR:{side:'server',value:'{ROOT}/server.jar'}});
 assert.equal(profile.processors[0].executionEnabled,false);
 assert.equal(profile.processorLibraries[0].coordinate,'net.neoforged:installertools:2.1.2');
 const plan=createForgeProcessorPlan(profile);
 assert.equal(plan.executable,false);
 assert.deepEqual(plan.requiredCoordinates,['net.neoforged:installertools:2.1.2']);
 assert.deepEqual(plan.steps[0].args,['--task','MCP_DATA','--input','{ROOT}/versions/1.21.1/client.jar','--side','client']);
});

test('rejects malformed NeoForge processor sides, classpath and data values',()=>{
 const metadata={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[]};
 const parse=extra=>parseNeoForgeInstallerProfile({installProfile:{minecraft:'1.21.1',...extra},versionMetadata:metadata,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'});
 assert.throws(()=>parse({processors:[{jar:'net.neoforged:tools:1.0',sides:['both'],args:[]}]}),/sides or classpath/);
 assert.throws(()=>parse({processors:[{jar:'net.neoforged:tools:1.0',classpath:['../escape'],args:[]}]}),/sides or classpath/);
 assert.throws(()=>parse({data:{BAD:['both','value']}}),/processor data entry/);
});


test('rejects NeoForge processor artifact URLs that do not match their declared Maven paths',()=>{
 const metadata={id:'1.21.1-neoforge-21.1.172',inheritsFrom:'1.21.1',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',libraries:[]};
 assert.throws(()=>parseNeoForgeInstallerProfile({installProfile:{minecraft:'1.21.1',libraries:[{name:'net.neoforged:installertools:2.1.2',downloads:{artifact:{path:'net/neoforged/installertools/2.1.2/installertools-2.1.2.jar',url:'https://maven.neoforged.net/releases/net/neoforged/installertools/2.1.2/other.jar',sha1:'a'.repeat(40),size:10}}}]},versionMetadata:metadata,gameVersion:'1.21.1',neoForgeVersion:'21.1.172'}),/processor library integrity metadata/);
});
