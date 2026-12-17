// Artifact-only CLI; does not launch a browser or publish anything.
const {compare}=require('./visual-evidence.cjs');
async function main(){
  const [command,before,after,directory,removed,added,...extra]=process.argv.slice(2);
  if(command==='--help'){
    console.log('node visual-evidence-cli.cjs compare BEFORE AFTER OUTPUT REMOVED_IDS ADDED_IDS');
    console.log('IDs are comma-separated; use an empty string for an empty side.');
    return;
  }
  if(command!=='compare'||!before||!after||!directory||removed===undefined||added===undefined||extra.length)throw Error('Invalid arguments; use --help');
  await compare({before,after,directory,removed:removed?removed.split(','):[],added:added?added.split(','):[]});
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
