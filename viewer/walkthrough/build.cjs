// Build once with Node; open the resulting self-contained file in any supported browser.
const fs=require("node:fs");
const path=require("node:path");
const {loadWalkthrough}=require("./load.cjs");
function renderWalkthrough(loaded){
  const payload=JSON.stringify(loaded).replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
  const template=fs.readFileSync(path.join(__dirname,"player.html"),"utf8");
  const script=fs.readFileSync(path.join(__dirname,"player.js"),"utf8");
  return template.replace(/__WALKTHROUGH_(PAYLOAD|SCRIPT)__/g,(_,kind)=>kind==="PAYLOAD"?payload:script);
}
function buildWalkthrough(input,output){
  fs.writeFileSync(output,renderWalkthrough(loadWalkthrough(input)),{flag:"wx",mode:0o600});
  return path.resolve(output);
}
if(require.main===module){
  if(process.argv.length!==4){console.error("Usage: node viewer/walkthrough/build.cjs BUNDLE NEW_HTML");process.exitCode=1}
  else{try{console.log(buildWalkthrough(process.argv[2],process.argv[3]))}catch(e){console.error(e.message);process.exitCode=1}}
}
module.exports={buildWalkthrough,renderWalkthrough};
