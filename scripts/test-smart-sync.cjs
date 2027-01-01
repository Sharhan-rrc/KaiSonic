const {start,waitAudio}=require('./tauri-test-session.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const app=await start('Original',[],{prepare:async(profile,id,file)=>{
  const folder=path.join(profile,'library');
  await fs.mkdir(folder);
  const index=path.join(profile,'rust-library.json');
  const data=JSON.parse(await fs.readFile(index));
  data.folders=[folder,path.join(profile,'Disconnected')];
  await fs.writeFile(index,JSON.stringify(data));
 }});
 try{
  const {page:p,id,profile}=app;
  p.setDefaultTimeout(16000);
  const nav=name=>p.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  const button=name=>p.getByRole('button',{name,exact:true});
  const state=()=>p.evaluate(()=>window.__TAURI__.core.invoke('music_state',{action:'load',state:null}));
  await nav('My Music');
  const auto=p.getByRole('checkbox',{name:'Smart Sync'});
  assert.equal(await auto.isChecked(),false);
  await button('Add to favorites: Original').click();
  await p.getByLabel('New playlist').fill('Keeper');
  await button('Create playlist').click();
  await button('Add songs').click();
  await p.getByLabel('Add or remove Original from playlist').selectOption({label:'Add to Keeper'});
  let saved=await state();
  for(let i=0;i<100&&saved.playlists[0]?.tracks[0]!==id;i++){
   await new Promise(resolve=>setTimeout(resolve,100));saved=await state();
  }
  assert.deepEqual(saved.playlists[0].tracks,[id]);
  assert.deepEqual(saved.favorites,[id]);
  const moved=path.join(profile,'library','Renamed.wav');
  await fs.rename(path.join(profile,'Original.wav'),moved);
  await button('Sync folders').click();
  await p.getByText('Unavailable folders (1)').waitFor();
  const track=async()=> (await p.evaluate(()=>window.kaisonic.library())).tracks.find(t=>t.id===id);
  assert.equal((await track()).url,'native:'+id);
  const away=path.join(profile,'away.wav');
  await fs.rename(moved,away);
  await button('Sync folders').click();
  await button('Review missing files (1)').click();
  await button('Locate file').waitFor();
  await fs.copyFile(away,path.join(profile,'library','Another name.wav'));
  await auto.check();
  await nav('Themes');
  await p.locator('.smart-sync').getByText(/recovered 1/).waitFor({state:'attached'});
  assert.equal((await track()).url,'native:'+id);
  assert.equal(await p.getByRole('heading',{name:'Themes',exact:true}).count(),1);
  await nav('My Music');
  await p.getByText(/recovered 1/).waitFor();
  assert.equal(await p.getByLabel('Library view').inputValue(),'missing');
  assert.deepEqual(await state(),saved);
  await p.getByLabel('Library view').selectOption({label:'Keeper'});
  await button('Play Original 1:30 · Local audio').click();
  await waitAudio(p,s=>s.trackId===id&&s.playing);
  await auto.uncheck();
  console.log('PASS opt-in sync, offline folder, renamed exact source, missing and restored identity, page, filter, favorites, playlist and playback');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
