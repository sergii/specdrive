// Standard-library bundle writer, independent of any execution engine.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {validateWalkthrough}=require("../../protocol/validate_walkthrough.cjs");
const {parseWalkthroughJSON}=require("../../protocol/parse_walkthrough.cjs");
function occupied(file){try{fs.lstatSync(file);return true}catch(e){if(e.code==="ENOENT")return false;throw e}}
function writeWalkthrough(destination,{guide_id,title,variants}){
  destination=path.resolve(destination);
  if(occupied(destination))throw Error("Destination exists");
  const temp=fs.mkdtempSync(path.join(path.dirname(destination),".walkthrough-"));
  try{
    fs.mkdirSync(path.join(temp,"assets"),{mode:0o700});
    let total=0;
    const manifest={format:"domstride.walkthrough",schema_version:1,guide_id,title,variants:variants.map((v,vi)=>({...v,steps:v.steps.map((s,si)=>{
      const {bytes,kind,...step}=s;
      if(bytes==null)return {...step,evidence:null};
      if(!Buffer.isBuffer(bytes)||!["screenshot","dom_snapshot"].includes(kind))throw Error("Invalid evidence");
      const limit=kind==="screenshot"?8388608:262144;
      total+=bytes.length;
      if(!bytes.length||bytes.length>limit||total>33554432)throw Error("Evidence size limit");
      const file="assets/v"+String(vi+1).padStart(2,"0")+"-step"+String(si+1).padStart(3,"0")+(kind==="screenshot"?".png":".html");
      fs.writeFileSync(path.join(temp,file),bytes,{flag:"wx",mode:0o600});
      return {...step,evidence:{kind,file,size_bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")}};
    })}))};
    validateWalkthrough(manifest);
    const json=JSON.stringify(manifest);
    validateWalkthrough(parseWalkthroughJSON(Buffer.from(json)));
    fs.writeFileSync(path.join(temp,"walkthrough.json"),json,{flag:"wx",mode:0o600});
    if(occupied(destination))throw Error("Destination exists");
    fs.renameSync(temp,destination);
    return destination;
  }finally{if(fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true})}
}
module.exports={writeWalkthrough};
