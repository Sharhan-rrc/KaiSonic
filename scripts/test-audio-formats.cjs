const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {start,delay,waitAudio}=require('./tauri-test-session.cjs');
(async()=>{
 const fixtureDir=path.resolve(__dirname,'..','tests','fixtures','audio');
 const files=(await fs.readdir(fixtureDir)).sort().map(name=>path.join(fixtureDir,name));
 const app=await start('Transport silence',files);
 const page=app.page;
 try{
  for(const file of files){
   const label=path.basename(file);
   // Select exact track from the shared library.
   await page.getByRole('navigation').getByRole('button',{name:'My Music'}).click();
   await page.locator('.track-list .track').filter({hasText:label}).click();
   const id=createHash('sha256').update(await fs.readFile(file)).digest('hex');
   const state=await waitAudio(page,s=>s.trackId===id&&(s.error||s.playing&&s.position>.15));
   assert.equal(state.error,null,label);
   assert.ok(state.playing,label+' did not play');
   assert.equal(await page.locator('audio').count(),0);
   await page.getByRole('button',{name:'Pause',exact:true}).click();
   await waitAudio(page,s=>!s.playing);
   if(state.duration>1.5){
    await page.getByRole('slider',{name:'Playback position'}).fill('1');
    await waitAudio(page,s=>Math.abs(s.position-1)<.1);
    await page.getByRole('button',{name:'Play',exact:true}).click();
    await waitAudio(page,s=>s.error||s.playing&&s.position>1.15);
    const resumed=await page.evaluate(()=>window.__TAURI__.core.invoke('audio_status'));
    assert.equal(resumed.error,null,label+' seek failed');
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await waitAudio(page,s=>!s.playing);
   }
   console.log('PASS '+label+' native decode'+(state.duration>1.5?', seek and resume':' (duration unavailable)'));
  }
  await page.getByRole('button',{name:'Repeat: off'}).click();
  await page.getByRole('button',{name:'Repeat: all'}).click();
  await page.locator('.track-list .track').filter({hasText:'silent.flac'}).click();
  await waitAudio(page,s=>s.playing&&s.position>.15);
  const current=await page.evaluate(()=>window.__TAURI__.core.invoke('audio_status'));
  const trackId=current.trackId;
  await page.getByRole('slider',{name:'Playback position'}).fill(String(current.duration-.4));
  await waitAudio(page,s=>s.playing&&s.position>current.duration-.7);
  await waitAudio(page,s=>s.trackId===trackId&&s.playing&&s.position<1);
  console.log('PASS native repeat-one restart');
  await page.getByRole('button',{name:'Next track',exact:true}).click();
  await waitAudio(page,s=>s.trackId!==trackId);
  console.log('PASS queue next track');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
