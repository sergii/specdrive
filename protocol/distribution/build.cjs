// Build a language-neutral contract distribution from the canonical source files.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"../..");
const mapping={
  "LICENSE":"LICENSE",
  "protocol/distribution/README.md":"README.md",
  "protocol/distribution/conformance.json":"fixtures/conformance.json",
  "protocol/walkthrough-v1.schema.json":"walkthrough-v1.schema.json",
  "protocol/fixtures/walkthrough-v1.metadata.json":"fixtures/walkthrough-v1.metadata.json",
  "protocol/parse_walkthrough.cjs":"node/parse_walkthrough.cjs",
  "protocol/validate_walkthrough.cjs":"node/validate_walkthrough.cjs",
  "adapters/ruby/parse_walkthrough.rb":"ruby/parse_walkthrough.rb",
  "adapters/ruby/validate_walkthrough.rb":"ruby/validate_walkthrough.rb"
};
function buildProtocol(destination){
  destination=path.resolve(destination);
  const entries=Object.entries(mapping).map(([source,file])=>{
    const p=path.join(root,source);
    if(!fs.lstatSync(p).isFile())throw Error("Invalid distribution source");
    return {file,bytes:fs.readFileSync(p)};
  }).sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0);
  const manifest={format:"walkthrough.protocol-preview",schema_version:1,wire_format:"domstride.walkthrough",wire_version:1,status:"experimental-preview",files:entries.map(({file,bytes})=>({file,size_bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")}))};
  fs.mkdirSync(destination,{mode:0o700});
  try{
    for(const {file,bytes} of entries){
      const p=path.join(destination,file);
      fs.mkdirSync(path.dirname(p),{recursive:true});
      fs.writeFileSync(p,bytes,{flag:"wx",mode:0o644});
    }
    fs.writeFileSync(path.join(destination,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
    return destination;
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e}
}
if(require.main===module){try{if(process.argv.length!==3)throw Error("Usage: node protocol/distribution/build.cjs NEW_DIRECTORY");console.log(buildProtocol(process.argv[2]))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={buildProtocol};
