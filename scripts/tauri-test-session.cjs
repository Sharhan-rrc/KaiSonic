const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const base=path.join(root,'.runtime','rust-smoke');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(title='Silence',extraFiles=[],options={}){
 await fs.mkdir(base,{recursive:true});
 const profile=options.profile||await fs.mkdtemp(path.join(base,'session-'));
 if(path.dirname(path.resolve(profile))!==path.resolve(base)||!/^session-[a-zA-Z0-9-]+$/.test(path.basename(profile)))throw Error('Invalid test profile');
 const file=path.join(profile,title+'.wav'), b=Buffer.alloc(44+16000*2*90);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);
 b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
 if(!options.reuse)await fs.writeFile(file,b);
 const id=createHash('sha256').update(b).digest('hex');
 const source={path:file,size:b.length,modified:options.reuse?0:(await fs.stat(file)).mtimeMs};
 const tracks=[{id,title,sources:[source]}];
 for(const file of extraFiles) {
  const data=await fs.readFile(file);
  const trackId=createHash('sha256').update(data).digest('hex');
  tracks.push({id:trackId,title:path.basename(file),sources:[{path:file,size:data.length,modified:options.reuse?0:(await fs.stat(file)).mtimeMs}]});
 }
 if(!options.reuse)await fs.writeFile(path.join(profile,'rust-library.json'),JSON.stringify({folders:[profile],tracks}));
 if(options.prepare)await options.prepare(profile,id,file);
 const port=19000+Math.floor(Math.random()*10000);
 const proc=spawn(path.join(root,'src-tauri','target','debug','kaisonic.exe'),[],{cwd:root,env:{...process.env,KAISONIC_RUST_TEST:'1',KAISONIC_RUST_TEST_PROFILE:path.basename(profile),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port}});
 const nativeLogs=[];proc.stderr.on('data',chunk=>nativeLogs.push(chunk.toString()));
 let browser;
 const close=async(keep=false)=>{
  if(browser)await browser.close().catch(()=>{});
  if(proc.exitCode===null){const exited=once(proc,'exit');proc.kill();await exited}
  if(!keep){
   const actual=await fs.realpath(profile),parent=await fs.realpath(base);
   if(path.dirname(actual)===parent&&/^session-[a-zA-Z0-9-]+$/.test(path.basename(actual)))
    await fs.rm(actual,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(e=>console.warn('Temporary profile cleanup:',e.message));
  }
 };
 try{
  for(let i=0;i<120&&!browser;i++){
   if(proc.exitCode!==null)throw Error('KaiSonic process stopped '+proc.exitCode);
   try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1200})}catch{await delay(500)}
  }
  if(!browser)throw Error('WebView2 did not start');
  const find=async(view='')=>{
   for(let i=0;i<120;i++){
    const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().includes('tauri.localhost')&&(view?p.url().includes('view='+view):!p.url().includes('view=')));
    if(page)return page;
    await delay(250);
   }
   throw Error('No window '+view);
  };
  const page=await find();
  await page.getByRole('heading',{name:'Home',exact:true}).waitFor();

  return {page,find,close,id,profile,pid:proc.pid,nativeLogs:()=>nativeLogs.join('')};
 }catch(e){await close();throw e}
}
async function waitAudio(page,predicate,timeout=10000){
 const end=Date.now()+timeout;
 let state;
 while(Date.now()<end){
  state=await page.evaluate(()=>window.__TAURI__.core.invoke('audio_status'));
  if(predicate(state))return state;
  if(state.error)throw Error(state.error);
  await delay(60);
 }
 throw Error('Native audio state timed out: '+JSON.stringify(state));
}
module.exports={start,delay,waitAudio};
