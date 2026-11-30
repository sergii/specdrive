// Local exact-byte review. The digest is an operator assertion, not a signature.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {preparePublication}=require("./publish.cjs");
const FILES=["README.md","embed.txt","guide.mdx","index.html","player.html","publication.json"];
const POLICY="synthetic-exact-byte-v1",LIMIT=64*1024*1024;
const sha=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
function occupied(file){try{fs.lstatSync(file);return true}catch(e){if(e.code==="ENOENT")return false;throw e}}
function readBounded(file,limit){
  const before=fs.lstatSync(file);
  if(!before.isFile()||before.size>limit)throw Error("Unexpected review file or size");
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size>limit||stat.dev!==before.dev||stat.ino!==before.ino)throw Error("Review file changed");
    const b=Buffer.alloc(stat.size+1);let n=0;
    while(n<b.length){const k=fs.readSync(fd,b,n,b.length-n,null);if(!k)break;n+=k}
    if(n!==stat.size)throw Error("Review file changed");
    return b.subarray(0,n);
  }finally{fs.closeSync(fd)}
}
function snapshot(directory,final=false){
  const root=path.resolve(directory);
  if(!fs.lstatSync(root).isDirectory()||fs.realpathSync(root)!==root)throw Error("Expected canonical review directory");
  const expected=[...FILES,...(final?["approval.json"]:[])].sort();
  if(JSON.stringify(fs.readdirSync(root).sort())!==JSON.stringify(expected))throw Error("Unexpected review directory contents");
  let total=0;const entries=FILES.map(file=>{
    const bytes=readBounded(path.join(root,file),Math.min(LIMIT-total,file==="publication.json"?1024*1024:LIMIT));
    total+=bytes.length;return {file,bytes,size_bytes:bytes.length,sha256:sha(bytes)};
  });
  const inventory=entries.map(({bytes,...entry})=>entry);
  const publication=JSON.parse(entries.find(e=>e.file==="publication.json").bytes.toString("utf8"));
  const content=inventory.filter(e=>e.file!=="publication.json");
  if(publication.format!=="viewer.walkthrough-publication"||publication.schema_version!==1||publication.review!=="requires-exact-byte-review"||!Array.isArray(publication.files)||publication.files.length!==content.length||
    !content.every(e=>publication.files.some(f=>f.file===e.file&&f.size_bytes===e.size_bytes&&f.sha256===e.sha256)))throw Error("Invalid candidate publication inventory");
  const review={format:"viewer.walkthrough-review",schema_version:1,policy:POLICY,files:inventory};
  const digest=sha(Buffer.from(JSON.stringify(review)));
  return {root,entries,review,digest};
}
function inspectPublication(directory){const {review,digest}=snapshot(directory);return {...review,digest}}
function requireDigest(digest){if(typeof digest!=="string"||!/^[0-9a-f]{64}$/.test(digest))throw Error("Explicit reviewed SHA-256 required")}
function receipt(digest){return {format:"viewer.walkthrough-approval",schema_version:1,policy:POLICY,decision:"operator-approved-synthetic",digest}}
function finalizePublication(candidate,destination,approvedDigest){
  requireDigest(approvedDigest);
  const {entries,digest}=snapshot(candidate);
  if(digest!==approvedDigest)throw Error("Review digest mismatch; review again");
  destination=path.resolve(destination);
  if(occupied(destination))throw Error("Destination exists");
  const temp=fs.mkdtempSync(path.join(path.dirname(destination),".walkthrough-review-"));
  try{
    for(const e of entries)fs.writeFileSync(path.join(temp,e.file),e.bytes,{flag:"wx",mode:0o600});
    fs.writeFileSync(path.join(temp,"approval.json"),JSON.stringify(receipt(digest),null,2)+"\n",{flag:"wx",mode:0o600});
    if(occupied(destination))throw Error("Destination exists");
    fs.renameSync(temp,destination);return destination;
  }finally{if(fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true})}
}
function verifyPublication(directory,approvedDigest){
  requireDigest(approvedDigest);
  const {root,digest}=snapshot(directory,true);
  if(digest!==approvedDigest)throw Error("Review digest mismatch; review again");
  const actual=readBounded(path.join(root,"approval.json"),4096);
  if(!actual.equals(Buffer.from(JSON.stringify(receipt(digest),null,2)+"\n")))throw Error("Approval receipt mismatch");
  return digest;
}
function run(args){
  if(args.length===3&&args[0]==="prepare")return preparePublication(args[1],args[2]);
  if(args.length===2&&args[0]==="inspect")return JSON.stringify(inspectPublication(args[1]),null,2);
  if(args.length===4&&args[0]==="finalize")return finalizePublication(args[1],args[2],args[3]);
  if(args.length===3&&args[0]==="verify")return verifyPublication(args[1],args[2]);
  throw Error("Usage: review.cjs prepare BUNDLE NEW_CANDIDATE | inspect CANDIDATE | finalize CANDIDATE NEW_DIRECTORY REVIEWED_SHA256 | verify DIRECTORY REVIEWED_SHA256");
}
if(require.main===module){try{console.log(run(process.argv.slice(2)))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={inspectPublication,finalizePublication,verifyPublication,run};
