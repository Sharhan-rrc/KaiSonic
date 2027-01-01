// Real temporary WAVs, generated in batches. Measures indexing metadata, not full-track fingerprinting.
const {start}=require('./tauri-test-session.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const base=path.resolve(__dirname,'../.runtime');
async function run(total,tracks){
 let before;
 const app=await start('Scale test',[],{prepare:async profile=>{
  await fs.writeFile(path.join(profile,'rust-library.json'),JSON.stringify({folders:[],tracks:tracks.slice(0,total)}));
  before=performance.now();
 }});
 try{
  const p=app.page;
  p.setDefaultTimeout(240000);
  const nav=name=>p.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  await nav('My Music');
  await p.getByRole('heading',{name:'My collection ('+total+')',exact:true}).waitFor();
  const ready=performance.now();
  const rows=p.getByRole('region',{name:'Library tracks'}).locator('li');
  assert.equal(await rows.count(),100);
  const query=tracks[total-1].title;
  const input=p.getByLabel('Search library',{exact:true});
  await input.fill(query);
  await p.getByRole('heading',{name:'My collection (1)',exact:true}).waitFor();
  assert.equal(await rows.count(),1);
  await p.getByRole('button',{name:'Add to favorites: '+query,exact:true}).click();
  const filtered=performance.now();
  await nav('Discover');
  await p.getByRole('button',{name:/My Music Your local/}).click();
  const field=p.getByRole('textbox',{name:'Search music or paste a link'});
  await field.fill(query);await field.press('Enter');
  const result=p.getByRole('button',{name:'Play '+query,exact:true});
  await result.waitFor();assert.ok(await result.isEnabled());
  const matched=performance.now();
  await nav('Home');
  await p.getByRole('region',{name:'Favorites'}).getByRole('button',{name:'Play '+query,exact:true}).waitFor();
  console.log(JSON.stringify({total,startToLibraryMs:Math.round(ready-before),initialRows:100,filterAndFavoriteMs:Math.round(filtered-ready),discoverMs:Math.round(matched-filtered)}));
 }finally{await app.close()}
}
(async()=>{
 const root=await fs.mkdtemp(path.join(base,'scale-wavs-'));
 try{
  const wav=Buffer.alloc(844);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  const tracks=[];
  for(let i=0;i<10000;i+=100){
   const folder=path.join(root,String(i));await fs.mkdir(folder);
   tracks.push(...await Promise.all(Array.from({length:100},async(_,n)=>{
    const title='Sample '+String(i+n+1).padStart(5,'0');
    const file=path.join(folder,title+'.wav'),bytes=Buffer.from(wav);
    bytes.writeUInt16LE(i+n,44);
    await fs.writeFile(file,bytes);
    return {id:createHash('sha256').update(bytes).digest('hex'),title,sources:[{path:file,size:bytes.length,modified:(await fs.stat(file)).mtimeMs}]};
   })));
   if(tracks.length%1000===0)console.log('Created',tracks.length);
   if(tracks.length===1000||tracks.length===10000)await run(tracks.length,tracks);
  }
 }finally{
  const real=await fs.realpath(root);
  if(path.dirname(real)===await fs.realpath(base)&&path.basename(real).startsWith('scale-wavs-'))await fs.rm(real,{recursive:true,force:true,maxRetries:5});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
