// Experimental, synthetic-only live browser evidence. No browser is launched here.
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {constants} = require('node:fs');
const MAX = 16 * 1024 * 1024;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const SHA = /^[a-f0-9]{40}$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function check(ok, code) { if (!ok) throw Error(code); }
function pngSize(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length >= 33 && bytes.length <= MAX && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a','hex')) && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii',12,16) === 'IHDR', 'INVALID_PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  check(width > 0 && height > 0 && width <= 12000 && height <= 12000 && width * height <= 40000000, 'PNG_DIMENSIONS');
  return {width,height};
}
function identity(p) {
  check(p && ['scenario','checkpoint','fixture','environment','attempt'].every(k=>typeof p[k]==='string'&&ID.test(p[k])) && typeof p.revision==='string'&&SHA.test(p.revision), 'INVALID_PROVENANCE');
  return Object.fromEntries(['scenario','checkpoint','fixture','environment','attempt','revision'].map(k=>[k,p[k]]));
}
function selectors(map) {
  check(map && typeof map==='object'&&!Array.isArray(map), 'INVALID_SELECTORS');
  const entries=Object.entries(map);
  check(entries.length<=32 && entries.every(([k,v])=>ID.test(k)&&typeof v==='string'&&v.length>0&&v.length<=512), 'INVALID_SELECTORS');
  return entries;
}
async function observe(page, entries, masks) {
  return page.evaluate(({entries,masks})=>{
    const measure=selector=>{
      const nodes=document.querySelectorAll(selector);
      if(nodes.length===0)return {status:'absent'};
      if(nodes.length!==1)return {status:'ambiguous'};
      const el=nodes[0], r=el.getBoundingClientRect(), style=getComputedStyle(el);
      if(r.width<=0||r.height<=0||style.visibility!=='visible'||style.display==='none')return {status:'hidden'};
      return {status:'measured',x:r.x,y:r.y,width:r.width,height:r.height};
    };
    return {viewport:{width:innerWidth,height:innerHeight},dpr:devicePixelRatio,scroll:{x:scrollX,y:scrollY},targets:Object.fromEntries(entries.map(([id,s])=>[id,measure(s)])),masks:masks.map(measure)};
  },{entries,masks});
}
function pixelBounds(r,v,size) {
  if(r.status!=='measured')return {status:r.status};
  const x=Math.max(0,r.x), y=Math.max(0,r.y), right=Math.min(v.width,r.x+r.width), bottom=Math.min(v.height,r.y+r.height);
  if(right<=x||bottom<=y)return {status:'offscreen'};
  const left=Math.floor(x*size.width/v.width), top=Math.floor(y*size.height/v.height);
  return {status:'measured',x:left,y:top,width:Math.ceil(right*size.width/v.width)-left,height:Math.ceil(bottom*size.height/v.height)-top,clipped:x!==r.x||y!==r.y||right!==r.x+r.width||bottom!==r.y+r.height};
}
async function writeBundle(directory, files) {
  // The caller supplies an existing trusted parent and a fresh output directory.
  await fs.mkdir(directory,{mode:0o700});
  for(const [name,bytes] of Object.entries(files))await fs.writeFile(path.join(directory,name),bytes,{flag:'wx',mode:0o600});
}
async function capture(page,{directory,provenance,targets={},requiredMasks=[],synthetic=false}={}) {
  check(synthetic===true,'SYNTHETIC_ONLY');
  check(page && ['evaluate','screenshot','locator','viewportSize'].every(k=>typeof page[k]==='function'),'UNSUPPORTED_LIVE_BROWSER');
  const p=identity(provenance), entries=selectors(targets);
  check(Array.isArray(requiredMasks)&&requiredMasks.length<=32&&requiredMasks.every(s=>typeof s==='string'&&s.length>0&&s.length<=512),'INVALID_MASKS');
  const before=await observe(page,entries,requiredMasks), v=page.viewportSize();
  check(v&&v.width===before.viewport.width&&v.height===before.viewport.height&&v.width>0&&v.height>0&&[1,2,3].includes(before.dpr),'UNSUPPORTED_VIEWPORT');
  check(before.masks.every(r=>r.status==='measured'&&r.x>=0&&r.y>=0&&r.x+r.width<=v.width&&r.y+r.height<=v.height),'MASK_UNAVAILABLE');
  const bytes=await page.screenshot({scale:'device',animations:'allow',mask:requiredMasks.map(s=>page.locator(s)),maskColor:'#224466'});
  const after=await observe(page,entries,requiredMasks);
  check(JSON.stringify(before)===JSON.stringify(after),'UNSTABLE_CAPTURE');
  const size=pngSize(bytes);
  check(size.width===v.width*before.dpr&&size.height===v.height*before.dpr,'DPR_MISMATCH');
  const manifest={format:'specdrive.visual-evidence',schema_version:1,kind:'live-browser',synthetic:true,provenance:p,viewport:v,dpr:before.dpr,scroll:before.scroll,image:{...size,bytes:bytes.length,sha256:digest(bytes)},targets:Object.fromEntries(Object.entries(before.targets).map(([k,r])=>[k,pixelBounds(r,v,size)])),mask_count:requiredMasks.length};
  await writeBundle(directory,{'capture.png':bytes,'capture.json':JSON.stringify(manifest,null,2)+'\n'});
  return manifest;
}
async function readLocal(dir,name,max) {
  check((await fs.lstat(dir)).isDirectory(),'INVALID_BUNDLE_DIRECTORY');
  const handle=await fs.open(path.join(dir,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{const info=await handle.stat();check(info.isFile()&&info.size<=max,'INVALID_ATTACHMENT');const data=await handle.readFile();check(data.length===info.size,'ATTACHMENT_CHANGED');return data;}finally{await handle.close();}
}
async function readCapture(dir) {
  const m=JSON.parse((await readLocal(dir,'capture.json',64*1024)).toString('utf8')), bytes=await readLocal(dir,'capture.png',MAX), size=pngSize(bytes);
  check(m.format==='specdrive.visual-evidence'&&m.schema_version===1&&m.kind==='live-browser'&&m.synthetic===true,'UNSUPPORTED_EVIDENCE');
  identity(m.provenance);
  check(m.image?.sha256===digest(bytes)&&m.image.bytes===bytes.length&&m.image.width===size.width&&m.image.height===size.height,'IMAGE_INTEGRITY');
  check([1,2,3].includes(m.dpr)&&Number.isInteger(m.viewport?.width)&&Number.isInteger(m.viewport?.height)&&m.viewport.width*m.dpr===size.width&&m.viewport.height*m.dpr===size.height,'INVALID_VIEWPORT');
  check(Number.isFinite(m.scroll?.x)&&Number.isFinite(m.scroll?.y)&&Number.isInteger(m.mask_count)&&m.mask_count>=0&&m.mask_count<=32,'INVALID_METADATA');
  check(m.targets&&typeof m.targets==='object'&&!Array.isArray(m.targets)&&Object.keys(m.targets).length<=32,'INVALID_TARGETS');
  for(const [id,r] of Object.entries(m.targets)) {
    check(ID.test(id)&&r&&['measured','absent','ambiguous','hidden','offscreen'].includes(r.status),'INVALID_TARGET');
    if(r.status==='measured')check(['x','y','width','height'].every(k=>Number.isInteger(r[k]))&&r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=size.width&&r.y+r.height<=size.height,'INVALID_BOUNDS');
  }
  return {m,bytes};
}
function overlay({m,bytes},ids) {
  const {width,height}=m.image;
  const rectangles=ids.map(id=>{const r=m.targets[id];return `<rect x="${r.x+0.5}" y="${r.y+0.5}" width="${r.width-1}" height="${r.height-1}" fill="none" stroke="#dc2626" stroke-width="${m.dpr}"/>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${bytes.toString('base64')}"/>${rectangles}</svg>\n`;
}
async function compare({before,after,directory,removed=[],added=[]}) {
  const a=await readCapture(before), b=await readCapture(after);
  check(['scenario','checkpoint','fixture','environment'].every(k=>a.m.provenance[k]===b.m.provenance[k])&&a.m.provenance.revision!==b.m.provenance.revision&&a.m.provenance.attempt!==b.m.provenance.attempt&&a.m.dpr===b.m.dpr&&a.m.viewport.width===b.m.viewport.width&&a.m.viewport.height===b.m.viewport.height&&a.m.scroll.x===b.m.scroll.x&&a.m.scroll.y===b.m.scroll.y&&a.m.mask_count===b.m.mask_count,'INCOMPATIBLE_CAPTURES');
  check([removed,added].every(ids=>Array.isArray(ids)&&ids.length<=32&&ids.every(id=>typeof id==='string'&&ID.test(id))&&new Set(ids).size===ids.length)&&removed.length+added.length>0,'INVALID_COMPARISON_TARGETS');
  for(const id of removed)check(a.m.targets[id]?.status==='measured'&&b.m.targets[id]?.status==='absent','REMOVAL_NOT_OBSERVED');
  for(const id of added)check(b.m.targets[id]?.status==='measured'&&a.m.targets[id]?.status==='absent','ADDITION_NOT_OBSERVED');
  const result={format:'specdrive.visual-comparison',schema_version:1,before:a.m,after:b.m,removed,added};
  const report='# Visual comparison (synthetic evidence)\n\nBaseline: `'+a.m.provenance.revision+'`\n\nCandidate: `'+b.m.provenance.revision+'`\n\n| Before | After |\n| --- | --- |\n| ![Before](before.annotated.svg) | ![After](after.annotated.svg) |\n\n[Clean before](before.png) · [Clean after](after.png)\n\nObserved target presence only; not a business test result.\n';
  await writeBundle(directory,{'before.png':a.bytes,'after.png':b.bytes,'before.annotated.svg':overlay(a,removed),'after.annotated.svg':overlay(b,added),'report.md':report,'comparison.json':JSON.stringify(result,null,2)+'\n'});
  return result;
}
module.exports={capture,compare,pixelBounds};
