// Local publication only. Explicit approval is an operator assertion, not redaction.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {loadWalkthrough}=require("./load.cjs"),{renderWalkthrough}=require("./build.cjs");
const escape=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// Escape all ASCII punctuation for Markdown/MDX text, including braces and backticks.
const prose=value=>String(value).replace(/\s+/g," ").trim().replace(/[!-/:-@\[-`{-~]/g,c=>"&#"+c.charCodeAt(0)+";");
function occupied(file){try{fs.lstatSync(file);return true}catch(e){if(e.code==="ENOENT")return false;throw e}}
// Publication is a separate metadata boundary. Unknown extensions belong to local evidence.
function pick(value,keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]))}
function publicationPayload(loaded){
  const m=loaded.manifest;
  const manifest={...pick(m,["format","schema_version","guide_id","title"]),variants:m.variants.map(v=>({
    ...pick(v,["id","application"]),
    viewport:pick(v.viewport,["width","height"]),
    source:{...pick(v.source,["producer","run_id","attempt_id","commit"]),...(["captured","reconstruction"].includes(v.source.viewport_basis)?{viewport_basis:v.source.viewport_basis}:{})},
    steps:v.steps.map(s=>({
      ...pick(s,["id","semantic_id","title","description","action"]),
      evidence:s.evidence===null?null:pick(s.evidence,["kind","file","size_bytes","sha256"]),
      ...(s.evidence?.kind==="dom_snapshot"&&s.derivation?.policy==="dom-minimize-v1"&&/^[0-9a-f]{64}$/.test(s.derivation.source_sha256)&&s.derivation.derived_sha256===s.evidence.sha256?{derivation:pick(s.derivation,["policy","source_sha256","derived_sha256"])}:{}),
      ...(s.evidence?.kind==="screenshot"&&s.capture_privacy?.policy==="required-mask-v1"?{capture_privacy:{policy:"required-mask-v1"}}:{}),
      ...(s.target?{target:pick(s.target,s.target.kind==="point"?["kind","x","y"]:["kind","key"])}:{})
    }))
  }))};
  return {manifest,assets:loaded.assets};
}
function publishWalkthrough(input,destination,{approved=false}={}){
  if(approved!==true)throw Error("Explicit --reviewed-synthetic approval required");
  return writePublication(input,destination,"operator-reviewed-synthetic");
}
function preparePublication(input,destination){return writePublication(input,destination,"requires-exact-byte-review")}
function writePublication(input,destination,review){
  const loaded=publicationPayload(loadWalkthrough(input)),{manifest}=loaded;
  destination=path.resolve(destination);
  if(occupied(destination))throw Error("Destination exists");
  const temp=fs.mkdtempSync(path.join(path.dirname(destination),".walkthrough-publish-"));
  try{
    const title=manifest.title,player="player.html";
    const iframe='<iframe src="./player.html" title="Interactive walkthrough" width="100%" height="900" loading="lazy" referrerpolicy="no-referrer"></iframe>';
    const mdxIframe='<iframe src="./player.html" title="Interactive walkthrough" width="100%" height={900} loading="lazy" referrerPolicy="no-referrer" />';
    const variants=manifest.variants.map(v=>({id:v.id,application:v.application,viewport:v.viewport,source:Object.fromEntries(["producer","run_id","attempt_id","commit","viewport_basis"].filter(k=>typeof v.source[k]==="string").map(k=>[k,v.source[k]])),steps:v.steps.map(s=>({id:s.semantic_id,title:s.title,description:s.description,evidence:s.evidence?.kind||"none"}))}));
    const markdown=["# "+prose(title),"","[Open interactive walkthrough](./player.html)","","The application variant can be selected in the player. Reconstructed DOM is not original pixel evidence.",""];
    for(const v of variants){
      markdown.push("## "+prose(v.application+" · "+v.id),"");
      for(const s of v.steps)markdown.push("1. **"+prose(s.title)+"**: "+prose(s.description));
      markdown.push("","Source: "+prose(v.source.producer+" / "+v.source.run_id+(v.source.commit?" / "+v.source.commit:"")),"");
    }
    const summary=variants.map(v=>'<section><h2>'+escape(v.application+" · "+v.id)+'</h2><ol>'+v.steps.map(s=>'<li><strong>'+escape(s.title)+'</strong>: '+escape(s.description)+'</li>').join("")+'</ol><p>Source: '+escape(v.source.producer+" / "+v.source.run_id+(v.source.commit?" / "+v.source.commit:""))+'</p></section>').join("");
    const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; frame-src \'self\' file:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(title)+'</title><style>*{box-sizing:border-box}body{font:16px/1.6 system-ui,sans-serif;margin:0;color:#172033;overflow-wrap:anywhere}main{width:100%;max-width:1100px;margin:auto;padding:20px;min-width:0}iframe{display:block;width:100%;border:1px solid #cbd5e1;border-radius:10px;box-sizing:border-box}section{margin-top:24px}a{color:#174eae}</style></head><body><main><h1>'+escape(title)+'</h1><p><a href="./player.html">Open standalone player</a>. Select the application variant in the player.</p>'+iframe+summary+'</main></body></html>';
    fs.writeFileSync(path.join(temp,player),renderWalkthrough(loaded),{flag:"wx",mode:0o600});
    const files={"index.html":html,"README.md":markdown.join("\n"),"guide.mdx":[markdown[0],"",mdxIframe,"",...markdown.slice(2)].join("\n"),"embed.txt":iframe+"\n"};
    for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(temp,name),bytes,{flag:"wx",mode:0o600});
    const inventory=[player,...Object.keys(files)].sort().map(file=>{const bytes=fs.readFileSync(path.join(temp,file));return {file,size_bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")}});
    fs.writeFileSync(path.join(temp,"publication.json"),JSON.stringify({format:"viewer.walkthrough-publication",schema_version:1,guide_id:manifest.guide_id,review,variants:variants.map(({steps,...v})=>({...v,step_count:steps.length})),files:inventory},null,2)+"\n",{flag:"wx",mode:0o600});
    if(occupied(destination))throw Error("Destination exists");
    fs.renameSync(temp,destination);
    return destination;
  }finally{if(fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true})}
}
if(require.main===module){
  if(process.argv.length!==5||process.argv[2]!=="--reviewed-synthetic"){console.error("Usage: node publish.cjs --reviewed-synthetic BUNDLE NEW_DIRECTORY");process.exitCode=1}
  else{try{console.log(publishWalkthrough(process.argv[3],process.argv[4],{approved:true}))}catch(e){console.error(e.message);process.exitCode=1}}
}
module.exports={publishWalkthrough,preparePublication};
