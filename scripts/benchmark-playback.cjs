const {start,delay}=require('./tauri-test-session.cjs');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs/promises');
const path=require('node:path');
function sample(pid){
 const code=`$all=Get-CimInstance Win32_Process; $ids=@(${pid}); do {$n=$ids.Count;$ids=@($ids+@($all | Where-Object {$_.ParentProcessId -in $ids} | ForEach-Object {$_.ProcessId}) | Sort-Object -Unique)}while($ids.Count -gt $n); $p=Get-Process -Id $ids -ErrorAction SilentlyContinue; [pscustomobject]@{cpu=($p|Measure-Object CPU -Sum).Sum;private=($p|Measure-Object PrivateMemorySize64 -Sum).Sum;working=($p|Measure-Object WorkingSet64 -Sum).Sum;processes=@($p).Count}|ConvertTo-Json -Compress`;
 return JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',code],{encoding:'utf8',windowsHide:true}));
}
(async()=>{
 let app;
 const label=process.argv[2]||'native';
 try{
  app=await start('Benchmark silence');
  const page=app.page;
  await page.getByRole('button',{name:'Play Benchmark silence'}).click();
  await page.waitForFunction(()=>{const a=document.querySelector('audio');return a?a.currentTime>.2:document.querySelector('[data-playback-engine="native"]')?.getAttribute('data-playing')==='true'});
  const theme=process.argv[3];
  if(theme==='Discover'){
   await page.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
   await page.getByRole('button',{name:/^My Music Your local/}).click();
   await page.getByRole('textbox',{name:'Search music or paste a link'}).fill('Benchmark');
   await page.getByRole('button',{name:'Search',exact:true}).click();
   await page.getByRole('region',{name:'Local matches'}).waitFor();
  }else if(theme){
   await page.getByRole('navigation').getByRole('button',{name:'Themes'}).click();
   await page.getByRole('button',{name:new RegExp('^'+theme+' ')}).click();
   await page.getByRole('button',{name:/Open Now Playing/}).click();
   await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'mini',value:null}));
   await (await app.find('mini')).locator('[data-theme-player]').waitFor();
  }
  await delay(1500);
  const begin=sample(app.pid),t0=Date.now(), readings=[];
  for(let i=0;i<5;i++){await delay(1000);readings.push(sample(app.pid))}
  const last=readings.at(-1),avg=key=>readings.reduce((a,x)=>a+x[key],0)/readings.length/1048576;
  const result={label,scenario:theme==='Discover'?'Discover local results while playing, main only':theme?theme+' main + mini':'Home main only',privateMiB:+avg('private').toFixed(1),workingSetMiB:+avg('working').toFixed(1),cpuOneCorePercent:+((last.cpu-begin.cpu)/(Date.now()-t0)*100000).toFixed(2),samples:readings.length,processes:last.processes};
  await fs.writeFile(path.resolve(__dirname,'..','.runtime','benchmark-'+label+'.json'),JSON.stringify(result,null,2));
  console.log(result);
 }finally{if(app)await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
