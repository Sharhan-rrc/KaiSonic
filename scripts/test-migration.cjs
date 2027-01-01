const {start,waitAudio,delay}=require('./tauri-test-session.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const oldId='a'.repeat(64),unknownId='b'.repeat(64);
async function read(page){return page.evaluate(()=>window.__TAURI__.core.invoke('music_state',{action:'load',state:null}))}
async function waitMusic(page,predicate){for(let i=0;i<80;i++){const state=await read(page);if(predicate(state))return state;await delay(100)}throw Error('Music changes were not saved to SQLite')}
(async()=>{
 let app;
 try{
  app=await start('Migration test',[],{prepare:async(profile,id)=>{
   await fs.mkdir(path.join(profile,'legacy-migration'),{recursive:true});
   await fs.writeFile(path.join(profile,'library.json'),JSON.stringify({folders:[],tracks:[{id:oldId,title:'Previously saved recording',sources:[]}]}));
   await fs.writeFile(path.join(profile,'legacy-migration','preferences.json'),JSON.stringify({
    'kaisonic.favorites':JSON.stringify([oldId,id,unknownId]),
    'kaisonic.playlists':JSON.stringify([{id:'legacy',name:'Previous playlist',tracks:[oldId,id,unknownId]}]),
    'kaisonic.recent':JSON.stringify([oldId,unknownId]),
    'kaisonic.mode':'light'}));
  }});
  const {page,id,profile}=app;
  const original=await fs.readFile(path.join(profile,'rust-library.json'));
  const state=await read(page);
  assert.deepEqual(state.favorites,[oldId,id,unknownId]);
  assert.deepEqual(state.playlists[0].tracks,[oldId,id,unknownId]);
  assert.deepEqual(state.recent,[oldId,unknownId]);
  assert.equal(await page.evaluate(()=>localStorage.getItem('kaisonic.mode')),'light');
  const snapshot=await page.evaluate(()=>window.kaisonic.library());
  assert.ok(snapshot.tracks.some(t=>t.id===oldId&&t.url.startsWith('missing:')));
  assert.ok(snapshot.tracks.some(t=>t.id===unknownId&&t.url.startsWith('missing:')));
  assert.ok(snapshot.tracks.some(t=>t.id===id&&t.url.startsWith('native:')));
  await page.getByRole('button',{name:'Remove from favorites: Migration test'}).click();
  await waitMusic(page,s=>!s.favorites.includes(id));
  await page.getByRole('navigation').getByRole('button',{name:'My Music'}).click();
  await page.getByRole('button',{name:/^Play Migration test/}).click();
  await waitAudio(page,s=>s.playing&&s.position>.2);
  await waitMusic(page,s=>s.recent[0]===id);
  await page.getByRole('button',{name:'Pause',exact:true}).click();await waitAudio(page,s=>!s.playing);
  await page.getByRole('navigation').getByRole('button',{name:'My Music'}).click();
  await page.getByLabel('New playlist').fill('New SQLite playlist');
  await page.getByRole('button',{name:'Create playlist'}).click();
  await page.getByLabel('Library view').selectOption('all');
  await page.getByLabel('Add or remove Migration test from playlist').selectOption({label:'Add to New SQLite playlist'});
  const saved=await waitMusic(page,s=>s.playlists.some(p=>p.name==='New SQLite playlist'&&p.tracks.includes(id)));
  const file=path.join(profile,'Migration test.wav'),renamed=path.join(profile,'Renamed fixture.wav');
  // Rename only the synthetic file; rescanning must attach the same recording ID.
  await fs.rename(file,renamed);
  const synced=await page.evaluate(()=>window.kaisonic.sync());
  assert.ok(synced.tracks.some(t=>t.id===id&&t.url.startsWith('native:')));
  assert.equal(synced.tracks.filter(t=>t.id===id).length,1);
  // Replaced contents at the same path must obtain a new recording; the previous one stays saved.
  await fs.appendFile(renamed,Buffer.from([0,0]));
  const newId=createHash('sha256').update(await fs.readFile(renamed)).digest('hex');
  const changed=await page.evaluate(()=>window.kaisonic.sync());
  assert.ok(changed.tracks.some(t=>t.id===id&&t.url.startsWith('missing:')));
  assert.ok(changed.tracks.some(t=>t.id===newId&&t.url.startsWith('native:')));
  assert.deepEqual(await read(page),saved);
  assert.deepEqual(await fs.readFile(path.join(profile,'rust-library.json')),original);
  // Clearing stale WebView values cannot overwrite SQLite on restart.
  await page.evaluate(()=>localStorage.clear());
  await app.close(true);app=null;
  app=await start('Migration test',[],{profile,reuse:true});
  assert.deepEqual(await read(app.page),saved);
  assert.ok((await app.page.evaluate(()=>window.kaisonic.library())).tracks.some(t=>t.id===id&&t.url.startsWith('missing:')));
  console.log('PASS SQLite migration, unknown/unavailable IDs, favorites, ordered playlists, history, rename, replacement, restart, stale storage and original index preservation');
 }finally{if(app)await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});