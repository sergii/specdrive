// Assemble only the Node walkthrough consumer; no npm install or publishing here.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"../..");
function buildPackage(destination){
  destination=path.resolve(destination);
  const version=fs.readFileSync(path.join(root,"viewer/VERSION"),"utf8").trim();
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error("Invalid version");
  const mapping={
    "viewer/distribution/cli.cjs":"cli.cjs",
    "viewer/distribution/README.md":"README.md",
    "LICENSE":"LICENSE",
    "protocol/walkthrough-v1.schema.json":"protocol/walkthrough-v1.schema.json",
    "protocol/validate_walkthrough.cjs":"protocol/validate_walkthrough.cjs",
    "protocol/parse_walkthrough.cjs":"protocol/parse_walkthrough.cjs"
  };
  for(const name of ["build.cjs","load.cjs","publish.cjs","review.cjs","player.html","player.js"])mapping["viewer/walkthrough/"+name]="walkthrough/"+name;
  const entries=Object.entries(mapping).map(([source,file])=>{
    const p=path.join(root,source);if(!fs.lstatSync(p).isFile())throw Error("Invalid package source");
    return {file,bytes:fs.readFileSync(p)};
  });
  const pkg={name:"walkthrough-preview-local",version,private:true,description:"Local experimental standalone walkthrough consumer",license:"MIT",engines:{node:">=22"},bin:{"walkthrough-preview":"cli.cjs"},files:["cli.cjs","walkthrough/","protocol/","manifest.json","LICENSE","README.md"],dependencies:{}};
  entries.push({file:"package.json",bytes:Buffer.from(JSON.stringify(pkg,null,2)+"\n")});
  fs.mkdirSync(destination,{mode:0o700});
  try{
    for(const {file,bytes} of entries){const p=path.join(destination,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:"wx",mode:file==="cli.cjs"?0o755:0o644})}
    const manifest={format:"viewer.walkthrough-preview-package",schema_version:1,version,files:entries.sort((a,b)=>a.file.localeCompare(b.file)).map(({file,bytes})=>({file,size_bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")}))};
    fs.writeFileSync(path.join(destination,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
    return destination;
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e}
}
if(require.main===module){try{if(process.argv.length!==3)throw Error("Usage: node viewer/distribution/build.cjs NEW_DIRECTORY");console.log(buildPackage(process.argv[2]))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={buildPackage};
