import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT_CATEGORIES, mergeContentResults, fromCurseForge, fromModrinth } from './content-catalog.js';

test('declares all requested content categories with correct provider mapping', () => {
  assert.deepEqual(Object.keys(CONTENT_CATEGORIES), ['mods', 'modpacks', 'resourcepacks', 'shaders', 'worlds']);
  assert.equal(CONTENT_CATEGORIES.mods.curseForgeClassId, 6);
  assert.equal(CONTENT_CATEGORIES.worlds.modrinth, null);
});

test('normalizes Modrinth and CurseForge records into source-labelled catalogue items', () => {
  const modrinth = fromModrinth({project_id:'abc',slug:'sodium',title:'Sodium',description:'Fast renderer',downloads:900,icon_url:'https://cdn.test/sodium.png'}, 'mods');
  const curseforge = fromCurseForge({id:42,slug:'sodium',name:'Sodium',summary:'Renderer',downloadCount:1200,logo:{url:'https://cdn.test/cf.png'}}, 'mods');
  assert.equal(modrinth.source, 'Modrinth');
  assert.equal(curseforge.source, 'CurseForge');
  assert.equal(modrinth.projectId, 'abc');
  assert.equal(curseforge.projectId, '42');
});

test('merges same-category duplicate titles and preserves both provider badges', () => {
  const merged = mergeContentResults([
    {id:'modrinth:a',title:'Sodium',category:'mods',source:'Modrinth',downloads:100,description:'A renderer',iconUrl:null},
    {id:'curseforge:2',title:'sodium',category:'mods',source:'CurseForge',downloads:200,description:'A Minecraft renderer',iconUrl:'https://cdn.test/icon.png'},
    {id:'modrinth:b',title:'Sodium',category:'shaders',source:'Modrinth',downloads:50,description:'Different category',iconUrl:null}
  ]);
  assert.equal(merged.length, 2);
  const sodium = merged.find(item => item.category === 'mods');
  assert.deepEqual(sodium.sources, ['Modrinth', 'CurseForge']);
  assert.equal(sodium.downloads, 200);
  assert.equal(sodium.iconUrl, 'https://cdn.test/icon.png');
});

test('does not merge unrelated titles or categories', () => {
  const merged = mergeContentResults([
    {id:'a',title:'Sodium',category:'mods',source:'Modrinth',downloads:1,description:''},
    {id:'b',title:'Sodium Extra',category:'mods',source:'Modrinth',downloads:2,description:''},
    {id:'c',title:'Sodium',category:'resourcepacks',source:'CurseForge',downloads:3,description:''}
  ]);
  assert.equal(merged.length, 3);
});
