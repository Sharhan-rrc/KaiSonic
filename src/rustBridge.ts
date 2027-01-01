import {mergeLegacyPreferences} from './legacyPreferences';
import type {Wish} from './discovery';
import type {PlaybackSnapshot} from './compact';
import {readMusicSeed,type ImportResult,type MusicState} from './library';

type Native={
 core:{invoke:<T>(cmd:string,args?:Record<string,unknown>)=>Promise<T>};
 event:{listen:<T>(name:string,fn:(event:{payload:T})=>void)=>Promise<()=>void>};
 window:{getCurrentWindow:()=>{startDragging:()=>Promise<void>}};
};
export const runtime=(window as Window & {__TAURI__?:Native}).__TAURI__;
export const rust=Boolean(runtime);
export type ProviderId='audius'|'radio';
export interface ProviderResult{duration?:number;id:string;provider:ProviderId;title:string;detail:string;playable:boolean;reason:string}
export const nativeProviders=runtime?{
 suggest:(query:string)=>runtime.core.invoke<import('./songSearch').SongHint[]>('song_suggestions',{query}),
 openCatalog:(id:string)=>runtime.core.invoke<void>('open_catalog',{id}),
 search:(provider:ProviderId,query:string)=>runtime.core.invoke<ProviderResult[]>('provider_search',{provider,query}),
 resolve:(url:string)=>runtime.core.invoke<ProviderResult[]>('provider_resolve',{url}),
 register:(provider:ProviderId,id:string)=>runtime.core.invoke<string>('provider_register',{provider,id})
}:null;
let wishlistQueue:Promise<unknown>=Promise.resolve();
function wishlistRequest(state:Wish[]|null){
 const next=wishlistQueue.catch(()=>{}).then(()=>runtime!.core.invoke<Wish[]>('wishlist',{state}));wishlistQueue=next;return next;
}
export const nativeWishlist=runtime?{load:()=>wishlistRequest(null),save:(state:Wish[])=>wishlistRequest(state)}:null;
export interface NativeAudioState {
 program?:string;
 trackId:string|null;position:number;duration:number;playing:boolean;ended:boolean;error:string|null;revision:number;gain:number;
}
let audioQueue:Promise<unknown>=Promise.resolve();
function audioCommand(action:string,id:string|null=null,playing:boolean|null=null,value:number|null=null):Promise<void>{
 if(!runtime)return Promise.resolve();
 const next=audioQueue.catch(()=>{}).then(()=>runtime.core.invoke<void>('audio_control',{action,id,playing,value}));
 audioQueue=next;
 return next;
}
export const nativeAudio=runtime?{
 output:(name:string)=>audioCommand('output',name),
 effects:(flags:number)=>audioCommand('effects',null,null,flags),
 configure:(id:string|null,playing:boolean)=>audioCommand('configure',id,playing),
 seek:(id:string,position:number)=>audioCommand('seek',id,null,position),
 restart:(id:string)=>audioCommand('restart',id),
 volume:(gain:number)=>audioCommand('volume',null,null,gain),
 subscribe:(fn:(state:NativeAudioState)=>void)=>{
  let active=true;
  const ready=runtime.event.listen<NativeAudioState>('audio-state',e=>{if(active)fn(e.payload)});
  void ready.then(()=>runtime.core.invoke<NativeAudioState>('audio_status')).then(state=>{if(active)fn(state)}).catch(console.error);
  return ()=>{active=false;void ready.then(unsubscribe=>unsubscribe()).catch(console.error)};
 }
}:null;
export async function loadMusicState():Promise<MusicState>{
 if(!runtime)return readMusicSeed();
 if(localStorage.getItem('kaisonic.legacyMigration.v1')!=='done'){
  const legacy=await runtime.core.invoke<Record<string,string>|null>('legacy_preferences');
  if(legacy)mergeLegacyPreferences(localStorage,legacy);
 }
 // Once SQLite is authoritative, do not read stale WebView music preferences.
 try{return await runtime.core.invoke<MusicState>('music_state',{action:'load',state:null});}
 catch(error){if(!String(error).includes('Missing migration seed'))throw error;}
 return runtime.core.invoke<MusicState>('music_state',{action:'load',state:readMusicSeed(true)});
}
let musicQueue:Promise<unknown>=Promise.resolve();
export function saveMusicState(state:MusicState):Promise<void>{
 if(!runtime)return Promise.resolve();
 const next=musicQueue.catch(()=>{}).then(()=>runtime.core.invoke<MusicState>('music_state',{action:'save',state})).then(()=>{});
 musicQueue=next;
 return next;
}
export async function backupRequest<T>(action:string,id=''){
 await Promise.all([musicQueue,wishlistQueue]);
 const prefs=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('kaisonic.')).map(k=>[k,localStorage.getItem(k)]));
 return runtime!.core.invoke<T>('backups',{action,id,prefs})
}
export function dragWindow(){void runtime?.window.getCurrentWindow().startDragging()}
if(runtime){
 document.documentElement.classList.add('rust-desktop');
 const {core,event}=runtime;
 const listen=<T,>(name:string,fn:(payload:T)=>void)=>{
  let active=true;
  const ready=event.listen<T>(name,e=>{if(active)fn(e.payload)});
  return ()=>{active=false;void ready.then(stop=>stop())};
 };
 const send=(action:string,value:unknown=null)=>core.invoke<void>('player',{action,value}).catch(error=>console.error('KaiSonic player command failed',action,error));
 type Saved=Omit<ImportResult,'tracks'>&{tracks:{id:string;title:string;available:boolean;provider?:ProviderId|null}[]};
 async function request(action:string){
  const data=await core.invoke<Saved|null>('library',{action});
  if(!data)return null;
  return {...data,tracks:data.tracks.map(({id,title,available,provider,...tags})=>({...tags,id,title,provider:provider??undefined,url:(provider?'online:':available?'native:':'missing:')+id}))};
 }
 if(!location.search.includes('view=')){
  window.kaisonic={library:async()=>(await request('snapshot'))!,importFiles:()=>request('files'),chooseFolders:()=>request('folders'),sync:async()=>(await request('sync'))!,onProgress:fn=>listen('scan',fn)};
 }
 window.kaisonicCompact={
  publish:value=>void send('publish',value),onCommand:fn=>listen('command',fn),
  onState:fn=>listen('snapshot',fn),command:value=>void send('command',value),
  getState:()=>core.invoke<PlaybackSnapshot|null>('snapshot'),
  openMini:()=>void send('mini'),minimizeMini:()=>void send('island'),
  restore:()=>void send('restore'),close:()=>void send('close'),
  expand:value=>void send('expand',value),setIslandEnabled:value=>void send('enabled',value)
 };
}
