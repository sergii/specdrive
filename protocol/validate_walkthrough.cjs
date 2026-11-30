// Experimental manifest validation only. Asset bytes remain untrusted.
const check=(ok,path)=>{if(!ok)throw new Error("Invalid walkthrough: "+path)};
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const id=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v);
const string=(v,max)=>typeof v==="string"&&v.length>0&&Buffer.byteLength(v)<=max;
const integer=(v,max)=>Number.isInteger(v)&&v>=1&&v<=max;
const array=(v,max)=>Array.isArray(v)&&v.length>=1&&v.length<=max;
const unit=v=>Number.isFinite(v)&&v>=0&&v<=1;
function unique(set,v,path){check(!set.has(v),path+" duplicate");set.add(v)}
function validateWalkthrough(m){
  check(object(m)&&m.format==="domstride.walkthrough"&&m.schema_version===1,"format/version");
  check(Buffer.byteLength(JSON.stringify(m))<=256*1024,"manifest size");
  check(id(m.guide_id)&&string(m.title,256)&&array(m.variants,16),"guide");
  const variants=new Set(), assets=new Map();
  let total=0;
  for(const v of m.variants){
    check(object(v)&&id(v.id)&&["desktop","mobile","tablet","other"].includes(v.application),"variant");
    unique(variants,v.id,"variant.id");
    check(object(v.viewport)&&integer(v.viewport.width,8192)&&integer(v.viewport.height,8192),"viewport");
    const s=v.source;
    check(object(s)&&string(s.producer,128)&&id(s.run_id),"source");
    if(s.attempt_id!==undefined)check(id(s.attempt_id),"source.attempt_id");
    if(s.commit!==undefined)check(string(s.commit,128),"source.commit");
    check(array(v.steps,100),"steps");
    const ids=new Set(), semantic=new Set();
    for(const step of v.steps){
      check(object(step)&&id(step.id)&&id(step.semantic_id)&&string(step.title,256)&&string(step.description,2048),"step");
      unique(ids,step.id,"step.id");unique(semantic,step.semantic_id,"step.semantic_id");
      if(step.action!==undefined)check(["fill","click","navigate","select","submit","other"].includes(step.action),"step.action");
      const e=step.evidence,t=step.target;
      if(e===null){check(t===undefined,"missing evidence target");continue}
      check(object(e)&&["screenshot","dom_snapshot"].includes(e.kind)&&typeof e.file==="string"&&/^assets\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.(png|html)$/.test(e.file),"evidence");
      check(e.file.endsWith(e.kind==="screenshot"?".png":".html")&&integer(e.size_bytes,e.kind==="screenshot"?8388608:262144)&&typeof e.sha256==="string"&&/^[0-9a-f]{64}$/.test(e.sha256),"asset metadata");
      const existing=assets.get(e.file);
      if(existing)check(existing.kind===e.kind&&existing.size_bytes===e.size_bytes&&existing.sha256===e.sha256,"conflicting asset");
      else{assets.set(e.file,e);total+=e.size_bytes;check(total<=32*1024*1024,"total asset size")}
      if(t!==undefined){
        check(object(t),"target");
        if(e.kind==="screenshot")check(t.kind==="point"&&unit(t.x)&&unit(t.y),"point");
        else check(t.kind==="marker"&&id(t.key),"marker");
      }
    }
  }
  return {assetCount:assets.size,assetBytes:total};
}
module.exports={validateWalkthrough};
