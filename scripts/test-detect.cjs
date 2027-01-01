const {start}=require('./tauri-test-session.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');

(async()=>{
 const benchmark=process.argv.includes('--benchmark');
 const app=await start('Calibration',[],{prepare:async(profile,id,file)=>{
  const wav=await fs.readFile(file);
  let state=7;
  for(let i=0;i<16000*10;i++){
   const t=i/16000,k=Math.floor(t*7);
   wav.writeInt16LE(Math.round(15000*Math.sin(2*Math.PI*t*(260+(k*k*31+57*k)%1320))),44+i*2);
  }
  await fs.writeFile(file,wav);
  const db=path.join(profile,'rust-library.json');
  const library=JSON.parse(await fs.readFile(db,'utf8'));
  library.tracks[0].id=createHash('sha256').update(wav).digest('hex');
  library.tracks[0].sources[0].modified=(await fs.stat(file)).mtimeMs;
  if(benchmark){
   // 99 distinct 30-second noise files plus the original calibration track.
   const noise=Buffer.from(wav.subarray(0,44+30*32000));
   noise.writeUInt32LE(noise.length-8,4);
   noise.writeUInt32LE(noise.length-44,40);
   let seed=1;
   for(let i=1;i<100;i++){
    for(let j=44;j<noise.length;j+=2){
     seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     noise.writeUInt16LE(seed>>>16,j);
    }
    const name='Noise '+i,filename=path.join(profile,name+'.wav');
    await fs.writeFile(filename,noise);
    library.tracks.push({id:createHash('sha256').update(noise).digest('hex'),title:name,
     sources:[{path:filename,size:noise.length,modified:(await fs.stat(filename)).mtimeMs}]});
   }
  }
  await fs.writeFile(db,JSON.stringify(library));
  const size=32000*2;
  const clip=Buffer.concat([wav.subarray(0,44),wav.subarray(44+132000,44+132000+size)]);
  clip.writeUInt32LE(size+36,4);clip.writeUInt32LE(size,40);
  for(let i=44;i<clip.length;i+=2){
   state=(Math.imul(state,1664525)+1013904223)>>>0;
   clip.writeInt16LE(clip.readInt16LE(i)+Math.round((state/2**32-.5)*12000),i);
  }
  await fs.writeFile(path.join(profile,'detect-test.wav'),clip);
 }});
 try{
  const p=app.page;
  p.setDefaultTimeout(benchmark?180000:30000);
  const button=name=>p.getByRole('button',{name,exact:true});
  await p.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
  await button('Smart Detect').click();
  const panel=p.getByRole('region',{name:'Smart Detect'});
  for(const name of ['Microphone','System audio']){
   await button(name).click();
   await button('Start 8-second recording').waitFor();
   assert.equal(await panel.getByRole('status').innerText(),'');
  }
  await button('Start 8-second recording').press('Escape');
  assert.ok(await button('Smart Detect').evaluate(e=>document.activeElement===e));
  await button('Smart Detect').click();
  await button('Audio clip').click();
  await p.evaluate(await fs.readFile(require.resolve('axe-core/axe.min.js'),'utf8'));
  const violations=await p.evaluate(async()=>(await window.axe.run('.smart-detect',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));
  assert.deepEqual(violations,[]);
  const cache=path.join(app.profile,'detect-v1.sqlite3');
  if(benchmark){
   await button('Choose clip').click();
   await button('Stop detection').press('Escape');
   await panel.getByText('Detection cancelled.').waitFor();
   await fs.rm(cache,{force:true});
  }
  let modified;
  for(let i=0;i<2;i++){
   const started=performance.now();
   await button('Choose clip').click();
   await panel.getByText(/Likely match near .*4 .*Calibration/).waitFor();
   await button('Play match').waitFor();
   assert.ok(await button('Choose clip').evaluate(e=>document.activeElement===e));
   const info=await fs.stat(cache);
   if(benchmark){
    assert.equal(await panel.getByText(/Skipped/).count(),0);
    console.log(i?'Warm':'Cold',Math.round(performance.now()-started),'ms, cache bytes',info.size);
   }
   assert.ok(info.size>0);
   if(i)assert.equal(info.mtimeMs,modified);
   modified=info.mtimeMs;
   assert.ok(!(await p.evaluate(()=>window.__TAURI__.core.invoke('audio_status'))).playing);
  }
  await fs.writeFile(path.join(app.profile,'detect-test.wav'),'invalid');
  await button('Choose clip').click();
  await panel.getByText(/Can't read/).waitFor();
  assert.equal(await button('Play match').count(),0);
  await button('Identify a link').click();
  assert.ok(await p.locator('.provider-query input').evaluate(e=>document.activeElement===e));
  console.log('Smart Detect passed: consent controls, noisy 2s clip, repeat scan, no autoplay, invalid clip, link focus.');
 }catch(e){console.error(await app.page.locator('.smart-detect').innerText());throw e}
 finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
