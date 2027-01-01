const {start}=require('./tauri-test-session.cjs');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
function uint32(value){
 const b=Buffer.alloc(4);b.writeUInt32BE(value);return b;
}
// Add a one-pixel PNG test picture to a copy of the project's silence fixture.
async function prepare(profile){
 const bytes=await fs.readFile(path.resolve(__dirname,'../tests/fixtures/audio/silent.flac'));
 assert.equal(bytes.toString('ascii',0,4),'fLaC');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const picture=Buffer.concat([uint32(3),uint32(9),Buffer.from('image/png'),uint32(0),uint32(1),uint32(1),uint32(16),uint32(0),uint32(png.length),png]);
 let pos=4;
 while(!(bytes[pos]&128))pos+=4+bytes.readUIntBE(pos+1,3);
 bytes[pos]&=127;
 pos+=4+bytes.readUIntBE(pos+1,3);
 const tagged=Buffer.concat([bytes.subarray(0,pos),uint32(0x86000000+picture.length),picture,bytes.subarray(pos)]);
 const file=path.join(profile,'Artwork.flac');
 await fs.writeFile(file,tagged);
 const tracks=[{title:'Artwork',id:createHash('sha256').update(tagged).digest('hex'),sources:[{path:file,size:tagged.length,modified:(await fs.stat(file)).mtimeMs}]}];
 await fs.writeFile(path.join(profile,'rust-library.json'),JSON.stringify({folders:[],tracks}));
}
(async()=>{
 const app=await start('Control',[],{prepare});
 try{
  const p=app.page;
  const button=p.getByRole('button',{name:'Play Artwork',exact:true});
  const image=button.locator('img');
  await image.waitFor();
  assert.equal(await image.evaluate(async el=>{await el.decode();return el.naturalWidth}),1);
  await button.hover();
  assert.equal(await button.locator('.home-transport').evaluate(el=>getComputedStyle(el).opacity),'1');
  console.log('PASS native Home thumbnail from embedded cover art, play overlay and accessible name');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
