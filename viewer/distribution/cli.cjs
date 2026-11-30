#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {buildWalkthrough}=require("./walkthrough/build.cjs");
const {publishWalkthrough}=require("./walkthrough/publish.cjs");
const args=process.argv.slice(2);
try{
  if(args.length===1&&args[0]==="--version")console.log(require("./package.json").version);
  else if(args.length===3&&args[0]==="build")console.log(buildWalkthrough(args[1],args[2]));
  else if(args.length===4&&args[0]==="publish"&&args[1]==="--reviewed-synthetic")console.log(publishWalkthrough(args[2],args[3],{approved:true}));
  else if(args[0]==="review")console.log(require("./walkthrough/review.cjs").run(args.slice(1)));
  else throw Error("Usage: walkthrough-preview --version | build BUNDLE NEW_HTML | publish --reviewed-synthetic BUNDLE NEW_DIRECTORY | review prepare/inspect/finalize/verify ...");
}catch(e){console.error(e.message);process.exitCode=1}
