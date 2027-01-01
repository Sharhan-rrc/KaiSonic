const {start,waitAudio}=require('./tauri-test-session.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const axePath=require.resolve('axe-core/axe.min.js');
const themes=[['Signature','signature'],['Aesthetic','aesthetic'],['Anime','anime'],['Cinema','cinema'],['Old School','old-school'],['Vinyl','vinyl'],['Forest','forest'],['Ocean','ocean'],['Aurora','aurora'],['Old Kingdom','kingdom'],['Night','night'],['Hourglass','hourglass'],['Black Hole','cosmos'],['Sunset','sunset']];
function silence(){const n=16000*90,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);return b;}
async function accessible(p){if(!await p.evaluate(()=>!!window.axe))await p.evaluate(await fs.readFile(axePath,'utf8'));const result=await p.evaluate(()=>window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);}
(async()=>{let app;
try{app=await start('Theme playback silence');const page=app.page;await page.getByRole('button',{name:/Play Theme playback silence/}).press('Enter');await waitAudio(page,s=>s.playing&&s.position>.25);await page.getByRole('button',{name:/Open Now Playing/}).press('Enter');await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'mini',value:null}));let mini=await app.find('mini');await mini.getByRole('button',{name:'Pause playback'}).press('Enter');await waitAudio(page,s=>!s.playing);
async function oneTimeline(win){
 const seek=win.getByRole('slider',{name:'Playback position',exact:true});
 assert.equal(await seek.count(),1,'Exactly one playback timeline');
 assert.equal(await win.locator('[data-theme-player][role="slider"]').count(),0,'Artwork must not be a second slider');
 assert.equal(await win.locator('[data-theme-player][tabindex]').count(),0,'Artwork is not focusable');
 return seek;
}
 async function gesture(win,art,id,reverse=false){
  await win.evaluate(()=>{
   window.__gestureTrace=[];
   if(!window.__gestureTracing){window.__gestureTracing=true;for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture','click'])document.addEventListener(type,e=>{window.__gestureTrace.push({type,x:e.clientX,y:e.clientY,target:e.target.closest?.('[data-theme-player]')?.dataset.themePlayer});if(window.__gestureTrace.length>30)window.__gestureTrace.shift();},true)}
  });

  const b=await art.boundingBox(),rotary=['vinyl','aurora','cosmos'].includes(id);
  if(rotary){
   const cx=b.x+b.width/2,cy=b.y+b.height/2,r=Math.min(b.width,b.height)*.35;
   await win.mouse.move(cx,cy-r);await win.mouse.down();
   for(let i=1;i<=8;i++){const a=-Math.PI/2+(reverse?-1:1)*Math.PI/2*i/8;await win.mouse.move(cx+Math.cos(a)*r,cy+Math.sin(a)*r);}
  }else{
   await win.mouse.move(b.x+b.width*(reverse?.75:.25),b.y+b.height/2);await win.mouse.down();
   await win.mouse.move(b.x+b.width*(reverse?.25:.75),b.y+b.height/2,{steps:8});
  }
  await win.mouse.up();
  const trace=await win.evaluate(()=>window.__gestureTrace);
  if(trace.filter(e=>e.type==='pointermove').length<8||trace.findIndex(e=>e.type==='lostpointercapture')<trace.findIndex(e=>e.type==='pointerup'))console.log('Pointer trace',id,trace);
 }
for(const [label,id] of themes){
 await page.getByRole('navigation').getByRole('button',{name:'Themes'}).press('Enter');
 await page.getByRole('button',{name:new RegExp('^'+label+' ')}).press('Enter');
 await page.getByRole('button',{name:/Open Now Playing/}).press('Enter');
 const artwork=page.locator('[data-theme-player="'+id+'"]');
 const small=mini.locator('[data-theme-player="'+id+'"]');
 await artwork.waitFor();await small.waitFor();
 const mainSeek=await oneTimeline(page),miniSeek=await oneTimeline(mini);
 for(const win of [page,mini]){
  assert.equal(await win.locator('.vinyl-control').count(),id==='vinyl'?1:0);
  await accessible(win);
 }
 await mainSeek.press('Home');await waitAudio(page,s=>s.position===0);
 await mainSeek.press('ArrowRight');await waitAudio(page,s=>Math.abs(s.position-5)<.5);
 await mini.waitForFunction(()=>Math.abs(Number(document.querySelector('[aria-label="Playback position"]').value)-5)<.5);
 await miniSeek.press('ArrowRight');await waitAudio(page,s=>Math.abs(s.position-10)<.5);
 // Real mouse capture must seek both directions without restoring the main window.
 await mainSeek.fill('45');await waitAudio(page,s=>Math.abs(s.position-45)<.1);
 await gesture(page,artwork,id);await waitAudio(page,s=>Math.abs(s.position-67.5)<1);
 await mainSeek.fill('45');await waitAudio(page,s=>Math.abs(s.position-45)<.1);
 await mini.waitForFunction(()=>Math.abs(Number(document.querySelector('[aria-label="Playback position"]').value)-45)<.1);
 await gesture(mini,small,id,true);await waitAudio(page,s=>Math.abs(s.position-22.5)<1);
 assert.equal(mini.isClosed(),false,'Artwork drag must not restore main');
 await accessible(mini);
 assert.ok(await mini.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2&&document.documentElement.scrollWidth<=innerWidth+2),'mini overflow: '+id);
 if(id!=='vinyl'){
  const frames=[[],[]];
  for(const val of [0,45,90,0]){
   await mainSeek.fill(String(val));
   await waitAudio(page,s=>s.position===val);
   for(const [i,win,control] of [[0,page,artwork],[1,mini,small]]){
    await win.waitForFunction(v=>Number(document.querySelector('[data-theme-player] canvas')?.dataset.renderedProgress)===v,val/90);
    const canvas=control.locator('canvas');
    frames[i].push(createHash('sha256').update(await canvas.evaluate(el=>el.toDataURL())).digest('hex'));
    assert.ok(await canvas.evaluate((el,limit)=>el.width*el.height<=limit,i===0?156000:46000),'Canvas pixel budget');
    if(id==='cosmos'&&val===90)assert.ok(await canvas.evaluate(el=>{
     const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
     return pixels.every((v,i)=>v===(i%4===3?255:0));
    }),'Black Hole must finish completely black');
   }
   if(process.env.KAISONIC_TEST_PREVIEWS&&['forest','cinema','cosmos'].includes(id)&&frames[0].length<=3)
    await artwork.screenshot({path:path.join(process.env.KAISONIC_TEST_PREVIEWS,id+val+'.png')});
  }
  for(const f of frames){assert.notEqual(f[0],f[1],id+' midpoint');assert.notEqual(f[1],f[2],id+' ending');assert.equal(f[0],f[3],id+' rewind');}
  // No repeating animation loop when paused at a fixed progress.
  const canvas=artwork.locator('canvas'),count=await canvas.getAttribute('data-render-count');
  await page.waitForTimeout(350);assert.equal(await canvas.getAttribute('data-render-count'),count);
  if(id==='forest'){
   await artwork.evaluate(el=>el.style.display='none');
   await page.waitForTimeout(200);
   await mainSeek.fill('30');await waitAudio(page,s=>Math.abs(s.position-30)<.1);
   await page.waitForTimeout(350);
   assert.equal(await canvas.getAttribute('data-render-count'),count,'Hidden artwork must not paint');
   await artwork.evaluate(el=>el.style.removeProperty('display'));
   await page.waitForFunction(()=>Math.abs(Number(document.querySelector('[data-theme-player] canvas')?.dataset.renderedProgress)-1/3)<.001);
   await mainSeek.fill('0');await waitAudio(page,s=>s.position===0);
   console.log('PASS hidden artwork skips drawing and catches up when shown');
  }
 }else{
  await mainSeek.fill('45');await waitAudio(page,s=>s.position===45);
  await mini.waitForFunction(()=>Number(document.querySelector('[data-theme-player="vinyl"]')?.dataset.progress)===.5);
  assert.ok(await artwork.locator('.vinyl-disc').evaluate(el=>el.style.transform.includes('180deg')));
  assert.equal(await artwork.evaluate(el=>getComputedStyle(el,'::after').content),'none','No vinyl progress ring');
  await mainSeek.fill('0');await waitAudio(page,s=>s.position===0);
 }
 console.log('PASS one timeline, artwork gestures in both directions, keyboard seeking and rewind: '+label);
}
// The collapsed and expanded Floating Island each expose the same single timeline.
await mini.getByRole('button',{name:'Minimize to Floating Island'}).press('Enter');
const island=await app.find('island');
const islandTimeline=await oneTimeline(island);
await islandTimeline.fill('30');await waitAudio(page,s=>Math.abs(s.position-30)<.1);
assert.ok(await island.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2&&document.documentElement.scrollWidth<=innerWidth+2),'Collapsed island overflow');
await accessible(island);
await island.getByRole('button',{name:'Expand player'}).press('Enter');
await island.getByRole('slider',{name:'Volume'}).waitFor();
const expandedSeek=await oneTimeline(island);
await expandedSeek.fill('15');await waitAudio(page,s=>Math.abs(s.position-15)<.1);
assert.ok(await island.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2&&document.documentElement.scrollWidth<=innerWidth+2),'Expanded island overflow');
await accessible(island);
// All fourteen worlds also seek in both Island sizes without opening another window.
for(const expanded of [true,false]){
 if(!expanded)await island.getByRole('button',{name:'Collapse player'}).press('Enter');
 for(const [label,id] of themes){
  await page.getByRole('navigation').getByRole('button',{name:'Themes'}).press('Enter');
  await page.getByRole('button',{name:new RegExp('^'+label+' ')}).press('Enter');
  const art=island.locator('[data-theme-player="'+id+'"]');await art.waitFor();
  await island.getByRole('slider',{name:'Playback position'}).fill('45');await waitAudio(page,s=>Math.abs(s.position-45)<.1);
  await island.waitForFunction(()=>Math.abs(Number(document.querySelector('[aria-label="Playback position"]').value)-45)<.1);
  await gesture(island,art,id);await waitAudio(page,s=>Math.abs(s.position-67.5)<1);
  assert.equal(island.isClosed(),false,'Island artwork must not open Mini');
 }
 await accessible(island);
}
console.log('PASS all fourteen worlds: expanded and collapsed Island artwork gestures');
await island.getByRole('button',{name:'Open main player'}).press('Enter');
await page.evaluate(()=>window.__TAURI__.core.invoke('player',{action:'mini',value:null}));
mini=await app.find('mini');
console.log('PASS collapsed and expanded Island: one seek control, compact fit and live synchronization');
const nav=name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).press('Enter');
await nav('Home');
const home=page.locator('.home-music');
await home.getByRole('button',{name:'Recently played'}).press('Enter');
await home.getByRole('button',{name:/Play Theme playback silence/}).press('Enter');
await waitAudio(page,s=>s.playing);
await home.getByRole('button',{name:/Add to favorites/}).press('Enter');
await home.getByRole('button',{name:'Back to Home',exact:true}).press('Enter');
await home.getByRole('button',{name:/Pause Theme playback silence/}).waitFor();
assert.equal(await home.getByRole('textbox').count(),0);
assert.equal(await home.locator('section[aria-label="Favorites"] li').count(),1);
await accessible(page);
await nav('Themes');
await page.getByRole('button',{name:/^Black Hole /}).press('Enter');
const toggle=page.getByRole('checkbox',{name:'Playback animations'});
await page.getByRole('slider',{name:'Playback position'}).fill('40');
await page.getByRole('button',{name:/Open Now Playing/}).press('Enter');

await nav('Themes');await toggle.uncheck();
await page.getByRole('button',{name:/Open Now Playing/}).press('Enter');
await mini.locator('.quiet-mark').waitFor();
for(const win of [mini,page]){
 assert.equal(await win.locator('canvas,.vinyl-control').count(),0);
 await accessible(win);
}

await mini.getByRole('slider',{name:'Playback position'}).fill('65');
await waitAudio(page,s=>s.position>=64.9);
await page.reload();
await home.getByRole('button',{name:/Play Theme playback silence/}).waitFor();
await nav('Settings');
assert.equal(await toggle.isChecked(),false);
console.log('PASS Home playback, separate history, favorites, reload and animation opt-out.');

}finally{if(app)await app.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
