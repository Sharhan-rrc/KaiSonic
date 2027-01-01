// Use the shared isolated SQLite desktop test harness.
const assert=require('node:assert/strict');
const {start,waitAudio,delay}=require('./tauri-test-session.cjs');
async function run(){
 const app=await start('Silence');const {find}=app;
 try{
  const page=await find('');
  page.on('pageerror',error=>console.error(error.message));
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  await button(page,'Play Silence').click();
  await waitAudio(page,s=>s.playing&&s.position>.2);
  assert.equal(await page.locator('audio').count(),0,'Desktop must not create a browser audio engine');
  console.log('PASS native library and Rust audio playback');
  await button(page,'Settings').click();
  await page.getByRole('slider',{name:'Mini Player transparency'}).fill('100');
  await page.getByRole('slider',{name:'Floating Island transparency'}).fill('57');
  assert.equal(await page.getByRole('button',{name:'Mini player',exact:true}).count(),0);
  await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'mini',value:null}));
  const mini=await find('mini');
  await mini.locator('[data-clear="true"]').waitFor();
  for(const [cmd,args] of [
   ['library',{action:'snapshot'}],
   ['wishlist',{state:null}],
   ['backups',{action:'list',id:'',prefs:{}}],
   ['identify',{mode:'file'}]
  ]){
   await assert.rejects(mini.evaluate(([cmd,args])=>window.__TAURI__.core.invoke(cmd,args),[cmd,args]),
    /Main window only|Open Smart Detect in the main window/);
  }
  console.log('PASS compact window cannot access library, wishlist, backups or detection');
  await button(mini,'Pause playback').press('Enter');
  await waitAudio(page,s=>!s.playing);
  await page.getByRole('slider',{name:'Mini Player transparency'}).fill('48');
  await mini.locator('[data-clear="false"]').waitFor();
  await button(page,'Mini Player Frosted glass').click();
  await mini.locator('[data-finish="glass"]').waitFor();
  await mini.getByRole('slider',{name:'Playback position'}).fill('40');
  await waitAudio(page,s=>Math.abs(s.position-40)<1);
  await mini.getByRole('slider',{name:'Volume'}).fill('0.25');
  await waitAudio(page,s=>Math.abs(s.gain-.25)<.01);
  await button(mini,'Play track').press('Enter');
  await waitAudio(page,s=>s.playing&&s.position>40.15);
  await button(mini,'Pause playback').press('Enter');
  await waitAudio(page,s=>!s.playing);
  await delay(8500);
  const paused=await page.evaluate(()=>window.__TAURI__.core.invoke('audio_status'));
  await button(mini,'Play track').press('Enter');
  await waitAudio(page,s=>s.playing&&s.position>paused.position+.15&&Math.abs(s.gain-.25)<.01);
  await button(mini,'Pause playback').press('Enter');
  await waitAudio(page,s=>!s.playing);
  console.log('PASS synchronized pause, seek, resume, volume, clear and frosted settings, long-pause recovery');
  await button(mini,'Minimize to Floating Island').click();
  const island=await find('island');
  await button(island,'Expand player').click();
  await island.getByRole('slider',{name:'Volume'}).waitFor();
  await island.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'region_test',value:null}));
  await island.getByRole('button',{name:/Open Mini Player$/}).click();
  const restoredMini=await find('mini');
  await restoredMini.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'region_test',value:null}));
  await restoredMini.getByRole('button',{name:/Restore main player$/}).click();
  await delay(600);
  assert.ok(restoredMini.isClosed());
  await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'minimize_test',value:null}));
  const automatic=await find('mini');
  await automatic.getByRole('button',{name:'Minimize to Floating Island'}).click();
  const doubleIsland=await find('island');
  await doubleIsland.getByRole('button',{name:/Open Mini Player$/}).dblclick();
  await delay(650);assert.ok(doubleIsland.isClosed());
  console.log('PASS automatic Mini, rounded native regions, Island single-click, Mini single-click, Island double-click');
 }finally{await app.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});