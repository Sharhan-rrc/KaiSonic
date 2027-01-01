import type {Track} from './player';
export type Counts={added:number;duplicate:number;skipped:number;errors:number};
export type Snapshot={tracks:Track[];folders:string[]};
export type ImportResult=Snapshot & {counts:Counts;cancelled?:boolean;offlineFolders?:string[]};
export interface Playlist {id:string;name:string;tracks:string[]}
export interface NativeLibrary{
 library:()=>Promise<Snapshot>;
 importFiles:(files:File[])=>Promise<ImportResult|null>;
 chooseFolders:()=>Promise<ImportResult|null>;
 sync:()=>Promise<ImportResult>;
 onProgress:(callback:(counts:Counts)=>void)=>()=>void;
}
declare global{interface Window{kaisonic?:NativeLibrary}}
export function readFavorites():Set<string>{try{const raw:unknown=JSON.parse(localStorage.getItem('kaisonic.favorites')??'[]');return new Set(Array.isArray(raw)?raw.filter((id):id is string=>typeof id==='string'):[]);}catch{return new Set();}}
export function readPlaylists():Playlist[]{try{const raw:unknown=JSON.parse(localStorage.getItem('kaisonic.playlists')??'[]');return Array.isArray(raw)?raw.filter((p):p is Playlist=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Array.isArray(p.tracks)&&p.tracks.every((id:unknown)=>typeof id==='string')):[];}catch{return [];}}
export function persist(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Storage unavailable */}}

export interface MusicState{favorites:string[];playlists:Playlist[];recent:string[];saved?:string[]}
export function readMusicSeed(strict=false):MusicState{
 const ids=(key:string):string[]=>{
  const value:unknown=JSON.parse(localStorage.getItem(key)??'[]');
  if(!Array.isArray(value)||!value.every(v=>typeof v==='string'))throw Error('Invalid legacy music data: '+key);
  return [...new Set(value)];
 };
 try{
  const playlists:unknown=JSON.parse(localStorage.getItem('kaisonic.playlists')??'[]');
  if(!Array.isArray(playlists)||!playlists.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Array.isArray(p.tracks)&&p.tracks.every((v:unknown)=>typeof v==='string')))throw Error('Invalid legacy playlists');
  return {favorites:ids('kaisonic.favorites'),playlists:playlists as Playlist[],recent:ids('kaisonic.recent'),saved:ids('kaisonic.saved')};
 }catch(error){if(strict)throw error;return {favorites:[...readFavorites()],playlists:readPlaylists(),recent:[],saved:[]};}
}