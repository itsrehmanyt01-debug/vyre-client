const CONTROL_KEYS = new Set(['W','A','S','D','SPACE','SHIFT','CTRL','E','Q','F','R','T','TAB','ESC','1','2','3','4','5','6','7','8','9','0','F1','F2','F3','F5','F11','ENTER','CHAT','INVENTORY','DROP','SWAP_HANDS','SNEAK','SPRINT','JUMP','MOUSE_LEFT','MOUSE_RIGHT','MOUSE_MIDDLE']);
const TYPES = new Set(['key','mouse']);
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

export const DEFAULT_CONTROL_LAYOUT = Object.freeze({
  schemaVersion: 1,
  id: 'vyre-default',
  name: 'VYRE Default',
  opacity: 0.78,
  controls: [
    {id:'forward',label:'W',binding:'W',type:'key',x:14,y:57,w:10,h:10},
    {id:'left',label:'A',binding:'A',type:'key',x:4,y:69,w:10,h:10},
    {id:'back',label:'S',binding:'S',type:'key',x:14,y:69,w:10,h:10},
    {id:'right',label:'D',binding:'D',type:'key',x:24,y:69,w:10,h:10},
    {id:'jump',label:'SPACE',binding:'SPACE',type:'key',x:25,y:84,w:20,h:9},
    {id:'sneak',label:'SHIFT',binding:'SHIFT',type:'key',x:4,y:84,w:18,h:9},
    {id:'inventory',label:'E',binding:'E',type:'key',x:88,y:62,w:9,h:9},
    {id:'drop',label:'Q',binding:'Q',type:'key',x:78,y:62,w:9,h:9},
    {id:'attack',label:'LMB',binding:'MOUSE_LEFT',type:'mouse',x:80,y:36,w:16,h:12},
    {id:'use',label:'RMB',binding:'MOUSE_RIGHT',type:'mouse',x:80,y:51,w:16,h:12},
    {id:'sprint',label:'CTRL',binding:'CTRL',type:'key',x:4,y:91,w:18,h:8}
  ]
});

export function validateControlLayout(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Control layout must be an object');
  if (input.schemaVersion !== 1) throw new TypeError('Unsupported control layout version');
  if (typeof input.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(input.id)) throw new TypeError('Invalid layout ID');
  const name = String(input.name || '').trim();
  if (!name || name.length > 40) throw new TypeError('Layout name must contain 1–40 characters');
  if (!Array.isArray(input.controls) || input.controls.length < 1 || input.controls.length > 40) throw new TypeError('A layout must contain 1–40 controls');
  const opacity = Number(input.opacity);
  if (!Number.isFinite(opacity) || opacity < 0.2 || opacity > 1) throw new TypeError('Opacity must be between 0.2 and 1');
  const ids = new Set();
  const controls = input.controls.map((control) => {
    if (!control || typeof control !== 'object' || Array.isArray(control)) throw new TypeError('Invalid control');
    if (typeof control.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(control.id) || ids.has(control.id)) throw new TypeError('Control IDs must be unique');
    ids.add(control.id);
    if (!TYPES.has(control.type) || !CONTROL_KEYS.has(control.binding)) throw new TypeError('Unsupported control type or binding');
    const label = String(control.label || control.binding).slice(0, 12);
    const x = Number(control.x), y = Number(control.y), w = Number(control.w), h = Number(control.h);
    if (![x,y,w,h].every(Number.isFinite) || x < 0 || y < 0 || w < 5 || h < 5 || w > 40 || h > 30 || x + w > 100 || y + h > 100) throw new TypeError('Control is outside the safe layout bounds');
    return {id:control.id,label,binding:control.binding,type:control.type,x,y,w,h};
  });
  return {schemaVersion:1,id:input.id,name,opacity:clamp(opacity,0.2,1),controls};
}

export function createDefaultControlLayout() {
  return validateControlLayout(JSON.parse(JSON.stringify(DEFAULT_CONTROL_LAYOUT)));
}

export function parseControlLayouts(serialized) {
  if (typeof serialized !== 'string' || serialized.length > 100000) return [createDefaultControlLayout()];
  try {
    const parsed = JSON.parse(serialized);
    if (!Array.isArray(parsed) || parsed.length > 20) return [createDefaultControlLayout()];
    const layouts = parsed.map(validateControlLayout);
    return layouts.length ? layouts : [createDefaultControlLayout()];
  } catch { return [createDefaultControlLayout()]; }
}

export function saveControlLayout(layouts, candidate) {
  const valid = validateControlLayout(candidate);
  const current = Array.isArray(layouts) ? layouts.filter(Boolean).map(validateControlLayout) : [];
  const index = current.findIndex((item) => item.id === valid.id);
  if (index >= 0) current[index] = valid;
  else {
    if (current.length >= 20) throw new RangeError('You can save up to 20 control layouts');
    current.push(valid);
  }
  return current;
}

export function updateControl(layout, controlId, patch) {
  const current = validateControlLayout(layout);
  const index = current.controls.findIndex((item) => item.id === controlId);
  if (index < 0) throw new RangeError('Control not found');
  const next = {...current,controls:current.controls.map((item,i)=>i===index?{...item,...patch}:item)};
  return validateControlLayout(next);
}

export const CONTROL_BINDINGS = Object.freeze([...CONTROL_KEYS].sort());
