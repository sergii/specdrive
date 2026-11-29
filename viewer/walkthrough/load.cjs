// Offline bounded asset loader. Input directories must not be concurrently modified.
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {TextDecoder}=require("node:util");
const localProtocol=path.join(__dirname,"../protocol/validate_walkthrough.cjs");
const sourceProtocol=path.join(__dirname,"../../protocol/validate_walkthrough.cjs");
// Resolve only the explicit package layout or the source checkout layout.
const packageRoot=path.resolve(__dirname,"..");
const packaged=fs.existsSync(path.join(packageRoot,"manifest.json"));
const {validateWalkthrough}=require(packaged?localProtocol:sourceProtocol);
const {parseWalkthroughJSON}=require(path.join(path.dirname(packaged?localProtocol:sourceProtocol),"parse_walkthrough.cjs"));
const utf8=bytes=>new TextDecoder("utf-8",{fatal:true}).decode(bytes);
function readRegular(file,limit){
  const info=fs.lstatSync(file);
  if(!info.isFile()||info.size>limit)throw Error("Invalid local file: "+path.basename(file));
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size>limit)throw Error("Invalid file size");
    const bytes=Buffer.alloc(stat.size+1);
    let n=0;
    while(n<bytes.length){const k=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!k)break;n+=k}
    if(n!==stat.size)throw Error("File changed during read");
    return bytes.subarray(0,n);
  }finally{fs.closeSync(fd)}
}
function loadWalkthrough(directory){
  const root=path.resolve(directory);
  if(!fs.lstatSync(root).isDirectory()||fs.realpathSync(root)!==root)throw Error("Expected canonical local bundle directory");
  const manifest=parseWalkthroughJSON(readRegular(path.join(root,"walkthrough.json"),256*1024));
  validateWalkthrough(manifest);
  const assets=Object.create(null);
  for(const variant of manifest.variants)for(const step of variant.steps){
    const e=step.evidence;
    if(!e||Object.hasOwn(assets,e.file))continue;
    const folder=path.join(root,"assets");
    if(!fs.lstatSync(folder).isDirectory()||fs.realpathSync(folder)!==folder)throw Error("Invalid asset directory");
    const bytes=readRegular(path.join(root,e.file),e.size_bytes);
    if(bytes.length!==e.size_bytes||crypto.createHash("sha256").update(bytes).digest("hex")!==e.sha256)throw Error("Asset integrity mismatch: "+e.file);
    if(e.kind==="screenshot"){
      const sig=Buffer.from([137,80,78,71,13,10,26,10]);
      if(bytes.length<33||!bytes.subarray(0,8).equals(sig)||bytes.readUInt32BE(8)!==13||bytes.toString("ascii",12,16)!=="IHDR")throw Error("Invalid PNG header");
      const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
      if(!width||!height||width>8192||height>8192||width*height>16777216)throw Error("PNG dimensions exceed limit");
      assets[e.file]={kind:e.kind,width,height,data:bytes.toString("base64")};
    }else{
      if(bytes.length>256*1024)throw Error("DOM snapshot exceeds preview limit");
      assets[e.file]={kind:e.kind,markup:utf8(bytes)};
    }
  }
  return {manifest,assets};
}
module.exports={loadWalkthrough};
