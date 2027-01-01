const {createServer}=require('node:http');
const {once}=require('node:events');
const {readFile,mkdir}=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {start,delay,waitAudio}=require('./tauri-test-session.cjs');
(async()=>{
 let origin,media=0,searches=0,requests=0;
 const stationId='12345678-1234-1234-1234-123456789abc';
 const item=(id,title)=>({id,title,user:{name:'Synthetic fixture'},is_streamable:true,is_stream_gated:false,is_available:true,is_unlisted:false,duration:4});
 const items=[item('Saved1','Saved Fixture'),item('Queue1','Queued Fixture'),item('Trial1','Queue Only Fixture')];
 const station=()=>({stationuuid:stationId,name:'Saved Station',country:'Test',lastcheckok:1,ssl_error:0,hls:0,codec:'MP3',url_resolved:origin+'/radio-stream'});
 const server=createServer((req,res)=>{requests++;const u=new URL(req.url,origin);const json=data=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(u.pathname==='/v1/tracks/search'){searches++;return json({data:items})}
  if(u.pathname==='/json/stations/search')return json([station()]);
  if(u.pathname==='/json/stations/byuuid/'+stationId)return json([station()]);
  const track=items.find(x=>u.pathname==='/v1/tracks/'+x.id);if(track)return json({data:track});
  if(u.pathname.includes('/stream')||u.pathname==='/radio-stream'){media++;res.writeHead(500);return res.end()}
  res.writeHead(404);res.end();
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;process.env.KAISONIC_PROVIDER_TEST_ORIGIN=origin;
 let app;
 try{
  app=await start('Usability Local',[path.resolve(__dirname,'../tests/fixtures/audio/silent.mp3'),path.resolve(__dirname,'../tests/fixtures/audio/silent.flac')]);let p=app.page;
  const nav=name=>p.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  const music=()=>p.evaluate(()=>window.__TAURI__.core.invoke('music_state',{action:'load',state:null}));
  async function waitMusic(predicate){for(let i=0;i<80;i++){const state=await music();if(predicate(state))return state;await delay(80)}throw Error('Music state did not persist')}
  await p.getByRole('button',{name:/Open Now Playing/}).click();await p.getByRole('heading',{name:'Up next (0)',exact:true}).waitFor();
  await nav('Home');await p.getByRole('button',{name:'Play Usability Local',exact:true}).click();await waitAudio(p,s=>s.trackId===app.id&&s.playing&&s.position>.1);
  await p.getByRole('button',{name:/Open Now Playing/}).click();await p.getByRole('button',{name:'Clear upcoming',exact:true}).click();
  await nav('My Music');await p.getByLabel('New playlist').fill('Native List');await p.getByRole('button',{name:'Create playlist',exact:true}).click();await p.getByRole('heading',{name:'Native List (0)',exact:true}).waitFor();await p.getByRole('button',{name:'Add songs',exact:true}).click();
  await nav('Discover');await p.getByRole('textbox',{name:'Search music or paste a link'}).fill('fixture');await p.getByRole('button',{name:'Search',exact:true}).click();await p.getByRole('button',{name:'Save Saved Fixture',exact:true}).waitFor();
  await p.getByRole('button',{name:'Save Saved Fixture',exact:true}).click();await p.getByRole('button',{name:'Saved Saved Fixture',exact:true}).waitFor();
  await waitMusic(s=>s.saved.includes('audius:Saved1'));await waitAudio(p,s=>s.trackId===app.id&&s.playing);assert.equal(media,0,'Saving must never fetch audio');
  await p.getByLabel('More actions for Queued Fixture',{exact:true}).click();await p.getByRole('button',{name:'Add to favorites: Queued Fixture',exact:true}).click();await waitMusic(s=>s.favorites.includes('audius:Queue1'));
  const savedRow=p.locator('li').filter({has:p.getByRole('button',{name:'Play Saved Fixture',exact:true})});await savedRow.getByLabel('More actions for Saved Fixture',{exact:true}).click();await savedRow.getByLabel('Add or remove Saved Fixture from playlist',{exact:true}).selectOption({label:'Add to Native List'});await waitMusic(s=>s.playlists.some(x=>x.name==='Native List'&&x.tracks.includes('audius:Saved1')));
  await savedRow.getByLabel('More actions for Saved Fixture',{exact:true}).click();
  await savedRow.getByRole('button',{name:'Add to queue',exact:true}).click();
  const trialRow=p.locator('li').filter({has:p.getByRole('button',{name:'Play Queue Only Fixture',exact:true})});await trialRow.getByLabel('More actions for Queue Only Fixture',{exact:true}).click();await trialRow.getByRole('button',{name:'Play next',exact:true}).click();
  await p.getByRole('button',{name:'Save Saved Station',exact:true}).click();await waitMusic(s=>s.saved.includes('radio:'+stationId));assert.equal(media,0);
  const beforeOrganize=requests;const stationRow=p.locator('li').filter({has:p.getByRole('button',{name:'Play Saved Station',exact:true})});
  await stationRow.getByLabel('More actions for Saved Station',{exact:true}).click();await stationRow.getByRole('button',{name:'Remove from saved music',exact:true}).click();await waitMusic(s=>!s.saved.includes('radio:'+stationId));
  await p.getByRole('button',{name:'Save Saved Station',exact:true}).click();await waitMusic(s=>s.saved.includes('radio:'+stationId));assert.equal(requests,beforeOrganize,'Known recordings can be organized without a provider request');

  await waitAudio(p,s=>s.trackId===app.id&&s.playing);await p.getByRole('button',{name:'Pause',exact:true}).click();await waitAudio(p,s=>!s.playing);
  const requestCount=searches;await nav('Themes');await nav('Discover');assert.equal(await p.getByRole('textbox',{name:'Search music or paste a link'}).inputValue(),'fixture');await p.getByRole('button',{name:'Saved Saved Fixture',exact:true}).waitFor();assert.equal(searches,requestCount);
  await p.getByRole('button',{name:/^Radio Browser Public/}).click();await p.getByRole('button',{name:'Saved Saved Station',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Play Saved Fixture',exact:true}).count(),0);await p.getByRole('button',{name:/^All sources Your/}).click();assert.equal(searches,requestCount,'Source filters should reuse current results');
  await p.evaluate(await readFile(require.resolve('axe-core/axe.min.js'),'utf8'));const violations=await p.evaluate(async()=>(await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));assert.deepEqual(violations,[]);
  await p.getByRole('button',{name:/Open Now Playing/}).click();await p.getByRole('heading',{name:'Up next (2)',exact:true}).waitFor();assert.match(await p.locator('.queue-list li').first().innerText(),/Queue Only Fixture/);await p.getByRole('button',{name:'Move down queued Queue Only Fixture',exact:true}).click();assert.match(await p.locator('.queue-list li').first().innerText(),/Saved Fixture/);
  await p.getByRole('button',{name:'Remove queued Queue Only Fixture',exact:true}).click();await p.getByRole('button',{name:'Clear upcoming',exact:true}).click();await waitAudio(p,s=>s.trackId===app.id&&!s.playing);
  await nav('My Music');await p.getByLabel('Library view').selectOption('all');await p.getByRole('heading',{name:'My collection (6)',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:/^Play Queue Only Fixture .*Audius · Online$/}).count(),0);
  await p.getByLabel('Library view').selectOption('indexed');await p.getByRole('button',{name:/^Play Queue Only Fixture .*Audius · Online$/}).waitFor();await p.getByLabel('Library view').selectOption('stations');await p.getByRole('button',{name:/^Play Saved Station .*Radio Browser · Live$/}).waitFor();
  const snapshot=await music(),profile=app.profile;assert.equal(media,0);await app.close(true);app=undefined;app=await start('Usability Local',[],{profile,reuse:true});p=app.page;
  assert.deepEqual(await p.evaluate(()=>window.__TAURI__.core.invoke('music_state',{action:'load',state:null})),snapshot);assert.equal((await p.evaluate(()=>window.__TAURI__.core.invoke('audio_status'))).trackId,null);
  await nav('My Music');await p.getByRole('heading',{name:'My collection (6)',exact:true}).waitFor();await p.getByLabel('Library view').selectOption({label:'Native List'});await p.getByRole('heading',{name:'Native List (1)',exact:true}).waitFor();
  await mkdir(path.resolve(__dirname,'../test-results'),{recursive:true});await p.screenshot({path:path.resolve(__dirname,'../test-results/usability-playlist.png')});
  console.log('PASS native search preservation, cached filters, direct save/favorite/playlist/queue with zero online audio, unchanged local playback, explicit queue editing, collection/history separation, accessibility and SQLite restart');
 }finally{if(app)await app.close();server.close();delete process.env.KAISONIC_PROVIDER_TEST_ORIGIN;}
})().catch(e=>{console.error(e);process.exitCode=1});
