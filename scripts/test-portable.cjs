// Test only an isolated copy. No real profile, signed package or user media required.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const base=path.resolve(__dirname,'..','.runtime');
const release=path.resolve(__dirname,'..','src-tauri','target','release');
const data='KaiSonic Data';
const zip=process.argv.includes('--zip');
const fixture=[{id:'portable',scope:'local',query:'Offline check'}];

async function check(folder,restart){
 const port=22000+Math.floor(Math.random()*10000);
 const proc=spawn(path.join(folder,'kaisonic.exe'),[],{
  cwd:base,env:{...process.env,KAISONIC_RUST_TEST:'1',KAISONIC_RUST_TEST_PROFILE:'session-portable',
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port}
 });
 const exited=once(proc,'exit');
 let browser;
 try{
  for(let i=0;i<100&&!browser;i++){
   assert.equal(proc.exitCode,null,'App exited before startup');
   try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1000})}catch{await delay(500)}
  }
  assert.ok(browser,'No WebView2 session');
  const context=browser.contexts()[0];
  const p=context.pages()[0]??await context.waitForEvent('page');
  await p.getByRole('heading',{name:'Home',exact:true}).waitFor();
  const welcome=p.getByRole('region',{name:'Welcome to KaiSonic'});
  if(!restart){
   await welcome.waitFor();
   if(zip)await p.screenshot({path:path.join(base,'welcome-beta.png'),scale:'css'});
   await p.getByRole('button',{name:'Dismiss welcome'}).click();
  }
  await p.getByRole('region',{name:'Favorites'}).waitFor();
  assert.equal(await welcome.count(),0);
  assert.ok((await fs.stat(path.join(folder,data,'kaisonic.sqlite3'))).size>0);
  const invoke=(cmd,args)=>p.evaluate(([cmd,args])=>window.__TAURI__.core.invoke(cmd,args),[cmd,args]);
  await assert.rejects(invoke('player',{action:'minimize_test',value:null}),/Invalid player action/);
  assert.deepEqual(await invoke('wishlist',{state:null}),restart?fixture:[]);
  if(!restart)await invoke('wishlist',{state:fixture});
  await p.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
  await p.getByRole('button',{name:'Smart Detect',exact:true}).click();
  await p.getByRole('button',{name:'Choose clip',exact:true}).waitFor();
  assert.equal(await p.locator('audio').count(),0);
 }finally{
  await browser?.close().catch(()=>{});
  if(proc.exitCode===null){proc.kill();await exited}
 }
}
(async()=>{
 await fs.mkdir(base,{recursive:true});
 const dir=await fs.mkdtemp(path.join(base,'portable-check-'));
 try{
  const original=path.join(dir,'Clean app'),moved=path.join(dir,'Moved app');
  await fs.mkdir(original);
  if(zip){
   const version=require('../package.json').version;
   const file=path.resolve(__dirname,'..','KaiSonic-Private-Beta-'+version+'-Windows-x64.zip');
   require('node:child_process').execFileSync('python',['-c','import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',file,original],{windowsHide:true});
  }else for(const file of ['kaisonic.exe','WebView2Loader.dll']){
   // The Windows MSVC build links the loader statically. GNU builds ship it alongside the executable.
   try{await fs.copyFile(path.join(release,file),path.join(original,file))}
   catch(e){if(file!=='WebView2Loader.dll'||e.code!=='ENOENT')throw e}
  }
  await check(original,false);
  // WebView2 children briefly hold profile handles after the host exits.
  for(let attempt=0;;attempt++){
   try{await fs.rename(original,moved);break}
   catch(error){
    if(!['EBUSY','EPERM','EACCES'].includes(error.code)||attempt>=60)throw error;
    await delay(250);
   }
  }
  await check(moved,true);
  console.log('PASS isolated portable startup, test controls disabled, local SQLite and wishlist after moving and restarting');
 }finally{
  const actual=await fs.realpath(dir);
  if(path.dirname(actual)===await fs.realpath(base)&&path.basename(actual).startsWith('portable-check-')){
   await fs.rm(actual,{recursive:true,force:true,maxRetries:8,retryDelay:400});
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
