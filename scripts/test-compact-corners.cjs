const {start,delay}=require('./tauri-test-session.cjs');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const run=promisify(execFile);
async function capture(bounds,file){const {stdout}=await run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'capture-compact.ps1'),'-X',String(bounds.x),'-Y',String(bounds.y),'-Width',String(bounds.width),'-Height',String(bounds.height),'-Output',file]);return JSON.parse(stdout.trim());}
(async()=>{let app;try{
 app=await start('Corner silence');const page=app.page;
 const out=path.resolve(__dirname,'../test-results/compact-corners');await fs.mkdir(out,{recursive:true});
 await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'mini',value:null}));
 let compact=await app.find('mini');
 for(const kind of ['mini','island']){
  if(kind==='island'){await compact.getByRole('button',{name:'Minimize to Floating Island'}).click();compact=await app.find('island');}
  for(const expanded of kind==='island'?[false,true]:[true]){
   if(kind==='island'&&expanded)await compact.getByRole('button',{name:'Expand player'}).click();
   for(const finish of ['Frosted glass','Clear']){
    await page.getByRole('navigation').getByRole('button',{name:'Settings'}).click();
    await page.getByRole('button',{name:(kind==='mini'?'Mini Player':'Floating Island')+' '+finish,exact:true}).click();
    await delay(700);
    const bounds=await compact.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'bounds_test',value:null}));
    const name=kind+(expanded?'-expanded':'')+'-'+finish.split(' ')[0];
    const shown=await capture(bounds,path.join(out,name+'.png'));
    await compact.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'visibility_test',value:false}));await delay(400);
    const hidden=await capture(bounds,path.join(out,name+'-background.png'));
    await compact.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'visibility_test',value:true}));await delay(400);
    assert.deepEqual(shown,hidden,'Desktop pixels must show through every outer corner: '+name);
    console.log('PASS composited desktop corner pixels: '+name);
   }
  }
 }
 assert.ok(!app.nativeLogs().includes('Rounded backdrop unavailable'),app.nativeLogs());
}finally{if(app)await app.close()}})().catch(e=>{console.error(e);process.exitCode=1});
