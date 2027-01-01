const {createServer}=require('node:http');
const {once}=require('node:events');
const {readFile,mkdir}=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {start,delay,waitAudio}=require('./tauri-test-session.cjs');
(async()=>{
 const bytes=await readFile(path.join(__dirname,'../tests/fixtures/audio/silent.mp3'));
 const radioId='12345678-1234-1234-1234-123456789abc';
 const open={id:'Public1',title:'Phase Six Local',permalink:'/fixture/authorized-silence',user:{name:'Synthetic fixture'},is_streamable:true,is_stream_gated:false,is_available:true,is_unlisted:false,duration:4};
 const gated={...open,id:'Gated1',title:'Restricted Fixture',permalink:'/fixture/restricted'};
 let origin,requests=[],media=0,gate=false;
 const station=()=>({stationuuid:radioId,name:'Fixture Station',country:'Test',lastcheckok:1,ssl_error:0,hls:0,codec:'MP3',url_resolved:origin+'/radio-stream'});
 const server=createServer((req,res)=>{
  const url=new URL(req.url,origin);requests.push(url.pathname+url.search);
  const json=(data,status=200,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(data))};
  const q=url.searchParams.get('query')||url.searchParams.get('name');
  if(url.pathname==='/search')return json({data:url.searchParams.get('q')==='Weekend Blinding Light'?[{id:123,title:'Blinding Lights',artist:{name:'The Weeknd'},album:{title:'After Hours'},rank:900}]:[]});
  if(url.pathname==='/v1/tracks/search'){
   if(q==='quota')return json({},429,{'Retry-After':'2'});
   if(q==='empty')return json({data:[]});
   if(q==='slow'){setTimeout(()=>{if(!res.destroyed)json({data:[{...open,id:'Stale1',title:'Stale Fixture'}]})},1800);return}
   return json({data:[{...gated,is_stream_gated:true},open,open]});
  }
  if(url.pathname==='/json/stations/search'){
   if(q==='quota')return json({},503);
   if(q==='empty')return json([]);
   return json([station()]);
  }
  if(url.pathname==='/v1/tracks')return json({data:[url.searchParams.get('permalink')==='/fixture/restricted'?{...gated,is_stream_gated:true}:{...open,is_stream_gated:gate}]});
  if(url.pathname==='/v1/tracks/Public1')return json({data:{...open,is_stream_gated:gate}});
  if(url.pathname==='/v1/tracks/Gated1')return json({data:{...gated,is_stream_gated:true}});
  if(url.pathname==='/v1/tracks/Missing1')return json({},404);
  if(url.pathname==='/json/stations/byuuid/'+radioId)return json([station()]);
  if(url.pathname==='/v1/tracks/Public1/stream'||url.pathname==='/radio-stream'){
   media++;res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':bytes.length});return res.end(bytes);
  }
  json({},404);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;process.env.KAISONIC_PROVIDER_TEST_ORIGIN=origin;
 let app;
 try{
  app=await start('Phase Six Local');const p=app.page;
  await p.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
  const field=p.getByRole('textbox',{name:'Search music or paste a link'});
  async function query(text,button='Search'){await delay(1100);await field.fill(text);await p.getByRole('button',{name:button,exact:true}).click();}
  async function settled(){await p.getByRole('button',{name:'Stop search',exact:true}).waitFor({state:'hidden'});}
  await query("Weekend's Blinding Light");await settled();
  const suggestion=p.getByRole('region',{name:'Song suggestions'});
  await suggestion.getByRole('button',{name:'Open on Deezer: Blinding Lights by The Weeknd'}).waitFor({timeout:5000});
  assert.equal(await suggestion.getByRole('button',{name:/Play/}).count(),0);
  await suggestion.getByRole('button',{name:/Save search for Blinding Lights/}).click();
  await p.getByRole('button',{name:'Remove saved search: Blinding Lights The Weeknd'}).click();
  await p.getByRole('button',{name:'Remove saved search: Blinding Lights The Weeknd'}).waitFor({state:'hidden'});
  assert.equal(media,0);
  await query('phase');await settled();
  const local=p.getByRole('region',{name:'Local matches'}),online=p.getByRole('region',{name:'Online matches'});
  assert.equal(await local.getByRole('button',{name:'Play Phase Six Local'}).count(),1);
  assert.equal(await online.getByRole('button',{name:'Play Phase Six Local'}).count(),1,'Same title remains a separate provider identity');
  assert.equal(await online.getByRole('button',{name:'Play Fixture Station'}).count(),1);
  assert.equal(await p.locator('.provider-list[aria-label="Playable results"] li').count(),2,'Duplicate exact IDs are deduplicated');
  assert(await local.evaluate((el)=>Boolean(el.compareDocumentPosition(document.querySelector('[aria-label="Online matches"]'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  assert.equal(media,0,'Search must not request audio');
  await p.evaluate(await readFile(require.resolve('axe-core/axe.min.js'),'utf8'));
  await p.locator('.provider-unavailable summary').click();
  const violations=await p.evaluate(async()=>(await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
  assert.deepEqual(violations,[],'Dynamic discovery results must be accessible');
  await p.locator('.provider-unavailable summary').click();

  await local.getByRole('button',{name:'Play Phase Six Local'}).click();await waitAudio(p,s=>s.trackId===app.id&&s.playing&&s.position>.1);
  await query('slow');await online.getByRole('button',{name:'Play Fixture Station'}).waitFor();
  await p.getByRole('button',{name:'Stop search'}).click();await delay(2100);
  assert.equal(await p.getByRole('button',{name:'Play Stale Fixture'}).count(),0,'Stopped responses cannot replace results');
  await waitAudio(p,s=>s.trackId===app.id&&s.playing);
  await query('quota');await settled();
  assert.match(await p.getByRole('group',{name:'Provider availability'}).innerText(),/rate limit/i);
  assert.match(await p.getByRole('group',{name:'Provider availability'}).innerText(),/temporarily unavailable/i);
  const before=requests.length;await p.getByRole('button',{name:'Retry Audius',exact:true}).click();await delay(100);assert.equal(requests.length,before,'Cooldown must prevent a retry request');
  await p.getByRole('button',{name:'Save search to wishlist'}).click();await p.getByRole('button',{name:'Search again: quota'}).waitFor();
  const saved=await p.evaluate(()=>window.__TAURI__.core.invoke('wishlist',{state:null}));assert.equal(saved.length,1);assert.equal(saved[0].scope,'all');
  const count=requests.length;await p.reload();await p.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();await p.getByRole('button',{name:'Search again: quota'}).waitFor();assert.equal(requests.length,count,'Reload does not query providers automatically');
  // Unsupported schemes/hosts and private links are rejected before any network call.
  for(const url of ['http://127.0.0.1/song.mp3','file:///D:/music/song.wav','https://audius.co.evil.test/a/b','https://audius.co/a/b?share_key=secret','https://api.audius.co/v1/tracks/Public1/stream']){
   const n=requests.length;const e=await p.evaluate(url=>window.__TAURI__.core.invoke('provider_resolve',{url}).then(()=>null,e=>e),url);assert.ok(e&&['unsupported','restricted'].includes(e.code));assert.equal(requests.length,n);
  }
  await delay(2100);
  const noMatch=await p.evaluate(()=>window.__TAURI__.core.invoke('provider_resolve',{url:'https://api.audius.co/v1/tracks/Missing1'}).then(()=>null,e=>e));assert.equal(noMatch.code,'missing');
  await query('https://audius.co/fixture/restricted','Play link');await settled();assert.equal(media,0);
  await query('https://audius.co/fixture/authorized-silence');await settled();assert.equal(media,0,'Link preview is metadata only');
  gate=true;await p.getByRole('button',{name:'Play Phase Six Local',exact:true}).click();await p.getByRole('status').filter({hasText:/unavailable|gated|unsupported/i}).first().waitFor();assert.equal(media,0,'Playback rechecks permission after preview');gate=false;
  await query('https://audius.co/fixture/authorized-silence','Play link');await waitAudio(p,s=>s.trackId==='audius:Public1'&&s.playing&&s.position>.05,20000);assert.equal(media,1);
  await query('https://www.radio-browser.info/history/'+radioId,'Play link');await waitAudio(p,s=>s.trackId==='radio:'+radioId&&s.playing&&s.position>.05,20000);assert.equal(media,2);
  assert.equal(await p.locator('audio').count(),0);
  await query('empty');await settled();assert.match(await p.getByRole('group',{name:'Provider availability'}).innerText(),/No matching results/);
  await mkdir(path.resolve(__dirname,'../test-results'),{recursive:true});await p.screenshot({path:path.resolve(__dirname,'../test-results/phase6-discovery.png')});
  await p.getByRole('button',{name:'Remove saved search: quota'}).click();await p.getByRole('button',{name:'Search again: quota'}).waitFor({state:'hidden'});assert.deepEqual(await p.evaluate(()=>window.__TAURI__.core.invoke('wishlist',{state:null})),[]);
  console.log('PASS unified local-first search, separate identities, partial results, stopped stale requests, typed errors, quota cooldown, wishlist reload, safe links, metadata-only preview, permission revalidation and silent Paste & Play');
 }finally{if(app)await app.close();server.close();delete process.env.KAISONIC_PROVIDER_TEST_ORIGIN;}
})().catch(e=>{console.error(e);process.exitCode=1});
