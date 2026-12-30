import test from 'node:test';
import assert from 'node:assert/strict';
import {createDefaultControlLayout,validateControlLayout,parseControlLayouts,saveControlLayout,updateControl} from './control-layouts.js';

test('default layout contains keyboard and mouse controls with valid bounds',()=>{
 const layout=createDefaultControlLayout();
 assert.ok(layout.controls.some(c=>c.binding==='W'));
 assert.ok(layout.controls.some(c=>c.binding==='MOUSE_LEFT'));
 assert.ok(layout.controls.some(c=>c.binding==='MOUSE_RIGHT'));
 assert.equal(layout.controls.length,11);
});
test('layout parser safely falls back on malformed data',()=>{
 assert.equal(parseControlLayouts('{broken').length,1);
 assert.equal(parseControlLayouts(JSON.stringify([{schemaVersion:99}])).length,1);
});
test('layout validation rejects duplicate IDs and unsafe coordinates',()=>{
 const layout=createDefaultControlLayout();
 const duplicate={...layout,controls:[...layout.controls,{...layout.controls[0]}]};
 assert.throws(()=>validateControlLayout(duplicate));
 const unsafe={...layout,controls:layout.controls.map((c,i)=>i?c:{...c,x:99})};
 assert.throws(()=>validateControlLayout(unsafe));
});
test('layouts can be saved, replaced and controls rebound',()=>{
 let layouts=[createDefaultControlLayout()];
 let changed=updateControl(layouts[0],'inventory',{binding:'TAB',label:'TAB'});
 layouts=saveControlLayout(layouts,changed);
 assert.equal(layouts.length,1);
 assert.equal(layouts[0].controls.find(c=>c.id==='inventory').binding,'TAB');
});
test('layout count is capped',()=>{
 let layouts=[];
 for(let i=0;i<20;i++) layouts=saveControlLayout(layouts,{...createDefaultControlLayout(),id:'layout-'+i,name:'Layout '+i});
 assert.throws(()=>saveControlLayout(layouts,{...createDefaultControlLayout(),id:'overflow',name:'Overflow'}));
});
