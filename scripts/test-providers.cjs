const {createServer}=require('node:http');
const {once}=require('node:events');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {start,delay,waitAudio}=require('./tauri-test-session.cjs');
(async()=>{
 const bytes=await readFile(path.join(__dirname,'..','tests','fixtures','audio','silent.mp3'));
 const radioId='12345678-1234-1234-1234-123456789abc';
 const open={id:'Public1',title:'Authorized Silence',user:{name:'Synthetic test'},is_streamable:true,is_stream_gated:false,is_available:true,is_unlisted:false,duration:4};
 const gated={...open,id:'Gated1',title:'Gated Silence',is_stream_gated:true};
 const slow={...open,id:'Slow1',title:'Slow Silent Connection'};
 let origin,media=0,gatedMedia=0,searches=0,slowRequests=0;
 const station=()=>({stationuuid:radioId,name:'Silent Radio',country:'Test',lastcheckok:1,ssl_error:0,hls:0,codec:'MP3',url_resolved:origin+'/radio-stream'});
 const server=createServer((req,res)=>{
  const url=new URL(req.url,origin);
  const json=data=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(url.pathname==='/v1/tracks/search'){searches++;return json({data:[gated,open,slow]})}
  if(url.pathname==='/v1/tracks/Public1')return json({data:open});
  if(url.pathname==='/v1/tracks/Gated1')return json({data:gated});
  if(url.pathname==='/v1/tracks/Slow1')return json({data:slow});
  if(url.pathname==='/v1/tracks/Slow1/stream'){slowRequests++;setTimeout(()=>{if(!res.destroyed){res.writeHead(200,{'Content-Type':'audio/mpeg'});res.end(bytes)}},5000);return}
  if(url.pathname==='/json/stations/search')return json([{...station(),stationuuid:'12345678-1234-1234-1234-123456789abd',name:'Unsupported Silent Radio',hls:1},station()]);
  if(url.pathname==='/json/stations/byuuid/'+radioId)return json([station()]);
  if(url.pathname==='/v1/tracks/Gated1/stream'){gatedMedia++;res.writeHead(403);return res.end()}
  if(url.pathname==='/v1/tracks/Public1/stream'||url.pathname==='/radio-stream'){
   media++;res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':bytes.length});return res.end(bytes);
  }
  res.writeHead(404);res.end();
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 origin='http://127.0.0.1:'+server.address().port;
 process.env.KAISONIC_PROVIDER_TEST_ORIGIN=origin;
 let session;
 try{
  session=await start('Offline Silence');const {page,id}=session;
  await page.getByRole('button',{name:'Discover',exact:true}).click();
  await page.getByRole('button',{name:/^Audius Independent/}).click();
  const field=page.locator('.provider-query');const bounds=await field.boundingBox();await field.click({position:{x:bounds.width-12,y:bounds.height/2}});
  assert(await page.getByRole('textbox',{name:'Search music or paste a link'}).evaluate(e=>e===document.activeElement));
  await page.getByRole('textbox',{name:'Search music or paste a link'}).fill('silence');
  await page.getByRole('textbox',{name:'Search music or paste a link'}).press('Enter');
  await page.getByRole('button',{name:'Play Authorized Silence'}).waitFor();
  assert.equal(await page.locator('.provider-list').first().locator('li').first().locator('strong').innerText(),'Authorized Silence');
  assert.equal(await page.getByRole('button',{name:'Unavailable: Gated Silence'}).count(),0);
  await page.locator('.provider-unavailable summary').click();assert(await page.getByRole('button',{name:'Unavailable: Gated Silence'}).isDisabled());
  assert.equal(media,0);assert.equal(searches,1);
  const rejected=await page.evaluate(()=>window.__TAURI__.core.invoke('provider_register',{provider:'audius',id:'Gated1'}).then(()=>false,()=>true));
  assert(rejected);assert.equal(gatedMedia,0);
  await page.getByRole('button',{name:'Play Authorized Silence'}).click();
  await waitAudio(page,s=>s.trackId==='audius:Public1'&&s.position>.05,30000);
  assert.equal(media,1);
  const state=await page.evaluate(()=>window.__TAURI__.core.invoke('audio_status'));assert.equal(state.duration,4);
  assert(await page.getByRole('slider',{name:'Playback position'}).isDisabled());
  await page.getByRole('button',{name:/Radio Browser/}).click();
  await page.getByRole('textbox',{name:'Search music or paste a link'}).fill('silence');
  await delay(1100);
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('button',{name:'Play Silent Radio'}).click();
  assert.equal(await page.locator('.provider-list').first().locator('li').first().locator('strong').innerText(),'Silent Radio');
  assert.equal(await page.getByRole('button',{name:'Unavailable: Unsupported Silent Radio'}).count(),0);
  await waitAudio(page,s=>s.trackId==='radio:'+radioId&&s.position>.05,30000);
  assert.equal(media,2);
  await page.getByRole('button',{name:'Home',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Play Silent Radio',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:/^Play Authorized Silence/}).count(),0);
  await page.getByRole('navigation').getByRole('button',{name:'My Music',exact:true}).click();
  await page.getByLabel('Library view').selectOption('indexed');
  await page.getByRole('button',{name:/^Play Offline Silence/}).click();
  await waitAudio(page,s=>s.trackId===id&&s.playing&&s.position>.05,10000);
  assert.equal(media,2);assert.equal(gatedMedia,0);
  const snap=await page.evaluate(()=>window.kaisonic.library());
  assert(snap.tracks.some(t=>t.id==='audius:Public1'&&t.provider==='audius'));
  assert(snap.tracks.some(t=>t.id==='radio:'+radioId&&t.provider==='radio'));
  open.is_stream_gated=true;
  const sourceRow=page.locator('li').filter({has:page.getByRole('button',{name:/^Play Authorized Silence/})});
  await delay(1100);
  await sourceRow.getByRole('button',{name:'Check source'}).click();
  await sourceRow.getByText(/unavailable, gated/).waitFor({timeout:5000});
  await waitAudio(page,s=>s.trackId===id&&s.playing);
  assert.equal(media,2);assert.equal(gatedMedia,0);
  await page.getByRole('button',{name:/^Play Authorized Silence/}).click();
  await page.waitForFunction(async()=>{const s=await window.__TAURI__.core.invoke('audio_status');return s.trackId==='audius:Public1'&&Boolean(s.error)},null,{timeout:20000});
  assert.equal(media,2);assert.equal(gatedMedia,0);
  await page.getByRole('button',{name:/^Play Offline Silence/}).click();
  await waitAudio(page,s=>s.trackId===id&&s.playing&&s.position>.05,10000);
  await page.getByRole('button',{name:'Discover',exact:true}).click();
  await page.getByRole('button',{name:/^Audius Independent/}).click();
  // Source checks share the Audius search cooldown.
  await delay(1100);
  await page.getByRole('textbox',{name:'Search music or paste a link'}).fill('slow');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('button',{name:'Play Slow Silent Connection'}).click();
  for(let i=0;i<70&&!slowRequests;i++)await delay(50);
  assert.equal(slowRequests,1);
  const switched=Date.now();
  await page.getByRole('button',{name:'Home',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Play Silent Radio',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:/^Play Authorized Silence/}).count(),0);
  await page.getByRole('navigation').getByRole('button',{name:'My Music',exact:true}).click();
  await page.getByLabel('Library view').selectOption('indexed');
  await page.getByRole('button',{name:/^Play Offline Silence/}).click();
  await waitAudio(page,s=>s.trackId===id&&s.playing&&s.position>.05,4000);
  assert(Date.now()-switched<4000);
  console.log('Provider search, gated rejection and revalidation, silent Audius and radio playback, persistent identities, offline playback and slow-provider cancellation: PASS');
 }finally{if(session)await session.close();server.close();delete process.env.KAISONIC_PROVIDER_TEST_ORIGIN;}
})().catch(e=>{console.error(e);process.exitCode=1});
