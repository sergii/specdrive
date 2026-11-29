const {defineConfig}=require("@playwright/test");
module.exports=defineConfig({testDir:"./tests",workers:1,retries:0,use:{baseURL:"http://127.0.0.1:3100",viewport:{width:1024,height:720}},webServer:{command:"npm run dev",url:"http://127.0.0.1:3100",timeout:120000,reuseExistingServer:false}});
