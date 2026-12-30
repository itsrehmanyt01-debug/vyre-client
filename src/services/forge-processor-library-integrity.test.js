import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createForgeProcessorLibraryDescriptor,
  resolveForgeProcessorLibraryIntegrity
} from './forge-processor-library-integrity.js';

const response = (body, { status = 200, url = '', headers = {} } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  url,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
  text: async () => body
});

test('builds canonical Forge Maven artifact paths from validated coordinates', () => {
  const descriptor = createForgeProcessorLibraryDescriptor('net.minecraftforge:installertools:1.4.0');
  assert.equal(descriptor.path, 'net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar');
  assert.equal(descriptor.url, 'https://maven.minecraftforge.net/net/minecraftforge/installertools/1.4.0/installertools-1.4.0.jar');
  const classifier = createForgeProcessorLibraryDescriptor('net.minecraftforge:tool:2.0:all');
  assert.equal(classifier.path, 'net/minecraftforge/tool/2.0/tool-2.0-all.jar');
  assert.throws(() => createForgeProcessorLibraryDescriptor('../evil:tool:1.0'), /Invalid Forge processor/);
});

test('resolves exact size and SHA-1 for missing installer tool libraries', async () => {
  const descriptor = createForgeProcessorLibraryDescriptor('net.minecraftforge:installertools:1.4.0');
  const fetchImpl = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      assert.equal(url, descriptor.url);
      return response('', { url, headers: { 'content-length': '4096' } });
    }
    assert.equal(url, descriptor.sha1Url);
    return response('a'.repeat(40) + '  installertools-1.4.0.jar\\n', { url });
  };
  const result = await resolveForgeProcessorLibraryIntegrity([
    'net.minecraftforge:installertools:1.4.0',
    'net.minecraftforge:installertools:1.4.0'
  ], { fetchImpl });
  assert.equal(result.length, 1);
  assert.equal(result[0].size, 4096);
  assert.equal(result[0].sha1, 'a'.repeat(40));
  assert.equal(result[0].verifiedMetadata, true);
});

test('fails closed on missing size, invalid checksum, and cross-origin redirects', async () => {
  const descriptor = createForgeProcessorLibraryDescriptor('net.minecraftforge:installertools:1.4.0');
  const missingSize = async url => url === descriptor.url
    ? response('', { url })
    : response('a'.repeat(40), { url });
  await assert.rejects(() => resolveForgeProcessorLibraryIntegrity(['net.minecraftforge:installertools:1.4.0'], { fetchImpl: missingSize }), /exact positive content length/);
  const invalidHash = async url => url === descriptor.url
    ? response('', { url, headers: { 'content-length': '20' } })
    : response('not-a-checksum', { url });
  await assert.rejects(() => resolveForgeProcessorLibraryIntegrity(['net.minecraftforge:installertools:1.4.0'], { fetchImpl: invalidHash }), /invalid SHA-1/);
  const redirected = async url => url === descriptor.url
    ? response('', { url: 'https://evil.example/tool.jar', headers: { 'content-length': '20' } })
    : response('a'.repeat(40), { url });
  await assert.rejects(() => resolveForgeProcessorLibraryIntegrity(['net.minecraftforge:installertools:1.4.0'], { fetchImpl: redirected }), /unexpected origin/);
});

test('bounds dependency list and rejects invalid coordinates before network access', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response(''); };
  await assert.rejects(() => resolveForgeProcessorLibraryIntegrity(['../bad:tool:1.0'], { fetchImpl }), /Invalid Forge processor/);
  await assert.rejects(() => resolveForgeProcessorLibraryIntegrity(Array(201).fill('net.minecraftforge:tool:1.0'), { fetchImpl }), /bounded/);
  assert.equal(calls, 0);
});


test('resolves NeoForge processor tools only from the official NeoForge Maven repository',async()=>{
 const descriptor=createForgeProcessorLibraryDescriptor('net.neoforged:installertools:2.1.2');
 assert.equal(descriptor.url,'https://maven.neoforged.net/releases/net/neoforged/installertools/2.1.2/installertools-2.1.2.jar');
 assert.equal(descriptor.source,'official-neoforged-maven');
 const fetchImpl=async(url,options={})=>response(options.method==='HEAD'?'':'c'.repeat(40)+'  installertools.jar',{
  url,headers:options.method==='HEAD'?{'content-length':'2048'}:{}
 });
 const result=await resolveForgeProcessorLibraryIntegrity(['net.neoforged:installertools:2.1.2'],{fetchImpl});
 assert.equal(result[0].url,descriptor.url);
 assert.equal(result[0].size,2048);
 assert.equal(result[0].sha1,'c'.repeat(40));
 assert.equal(result[0].source,'official-neoforged-maven');
});

test('does not guess repositories for unrelated processor coordinates',()=>{
 assert.throws(()=>createForgeProcessorLibraryDescriptor('org.ow2.asm:asm:9.7'),/No approved official/);
});
