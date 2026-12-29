import test from 'node:test';
import assert from 'node:assert/strict';
import { createCurseForgeInstallFile, getCurseForgeLoaderType } from './curseforge.js';

const sample={id:1234,modId:99,fileName:'foamfix.jar',displayName:'FoamFix',downloadUrl:'https://edge.forgecdn.net/files/foamfix.jar',fileLength:256,gameVersions:['1.12.2','Forge'],hashes:[{algo:1,value:'a'.repeat(40)},{algo:2,value:'b'.repeat(32)}]};
test('normalizes a CurseForge file using SHA-1, exact version, HTTPS and byte size',()=>{
 const file=createCurseForgeInstallFile(sample,{gameVersion:'1.12.2',loader:'Forge'});
 assert.deepEqual({filename:file.filename,hashAlgorithm:file.hashAlgorithm,hash:file.hash,size:file.size,loader:file.loader},{filename:'foamfix.jar',hashAlgorithm:'sha1',hash:'a'.repeat(40),size:256,loader:'forge'});
 assert.equal(file.url,sample.downloadUrl);
});
test('rejects CurseForge files without exact version, safe name, URL, SHA-1 or size',()=>{
 assert.throws(()=>createCurseForgeInstallFile({...sample,gameVersions:['1.20.1']},{gameVersion:'1.12.2',loader:'Forge'}),/does not explicitly match/);
 assert.throws(()=>createCurseForgeInstallFile({...sample,fileName:'../evil.jar'},{gameVersion:'1.12.2',loader:'Forge'}),/unsafe filename/);
 assert.throws(()=>createCurseForgeInstallFile({...sample,downloadUrl:null},{gameVersion:'1.12.2',loader:'Forge'}),/downloadable file URL/);
 assert.throws(()=>createCurseForgeInstallFile({...sample,hashes:[{algo:2,value:'b'.repeat(32)}]},{gameVersion:'1.12.2',loader:'Forge'}),/SHA-1 checksum/);
 assert.throws(()=>createCurseForgeInstallFile({...sample,fileLength:0},{gameVersion:'1.12.2',loader:'Forge'}),/exact file size/);
});
test('maps CurseForge loader filters',()=>{
 assert.equal(getCurseForgeLoaderType('Forge'),1);
 assert.equal(getCurseForgeLoaderType('Fabric'),4);
 assert.equal(getCurseForgeLoaderType('NeoForge'),6);
});
