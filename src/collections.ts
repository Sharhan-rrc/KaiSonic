import type {Track} from './player';
import type {Playlist} from './library';
export type LibrarySort='artist'|'album'|'duration'|'added'|'order'|'title'|'source';
export function collectionIds(saved:string[],favorites:Set<string>,playlists:Playlist[]){return new Set([...saved,...favorites,...playlists.flatMap(p=>p.tracks)])}
export function libraryView(tracks:Track[],filter:string,collected:Set<string>,favorites:Set<string>,playlists:Playlist[],recent:string[],query:string,sort:LibrarySort){
 const playlist=playlists.find(p=>p.id===filter),ids=playlist?.tracks;
 const ordered=ids??(filter==='history'?recent:undefined);
 const ranks=ordered?new Map(ordered.map((id,index)=>[id,index])):null;
 const selected=tracks.filter(t=>{
  const saved=!t.provider||collected.has(t.id);
  if(ranks)return ranks.has(t.id);
  switch(filter){case 'favorites':return favorites.has(t.id);case 'online':return saved&&!!t.provider;case 'local':return !t.provider;case 'songs':return saved&&t.provider!=='radio';case 'stations':return saved&&t.provider==='radio';case 'missing':return saved&&t.url.startsWith('missing:');case 'indexed':return true;default:return saved;}
 });
 const name=playlist?.name??({'all':'My collection','favorites':'Favorites','online':'Saved online music','local':'Local files','songs':'Saved songs','stations':'Saved stations','history':'Recently played','missing':'Missing files','indexed':'All indexed sources'}[filter]??'My collection');
 const needle=query.trim().toLocaleLowerCase();
 const list=needle?selected.filter(t=>[t.title,t.artist,t.album,t.version].join(' ').toLocaleLowerCase().includes(needle)):selected;
 if(sort==='added')list.reverse();
 else if(sort==='duration')list.sort((a,b)=>(a.duration||Infinity)-(b.duration||Infinity));
 else if(sort==='artist'||sort==='album')list.sort((a,b)=>(a[sort]||'~').localeCompare(b[sort]||'~')||(a.album||'').localeCompare(b.album||'')||parseInt(a.disc||'1')-parseInt(b.disc||'1')||parseInt(a.number||'0')-parseInt(b.number||'0')||a.title.localeCompare(b.title));
 else if(sort==='title')list.sort((a,b)=>a.title.localeCompare(b.title));
 else if(sort==='source')list.sort((a,b)=>(a.provider??'').localeCompare(b.provider??'')||a.title.localeCompare(b.title));
 else if(ranks)list.sort((a,b)=>ranks.get(a.id)!-ranks.get(b.id)!);
 return {list,total:selected.length,name,playlist};
}
export function enqueue(ids:string[],id:string,current:string|null,next=false){
 const queue=ids.filter(x=>x!==id);
 if(!next)return [...queue,id];
 const index=current?queue.indexOf(current):-1;queue.splice(index+1,0,id);return queue;
}
export function moveId(ids:string[],id:string,offset:number){const out=[...ids],i=out.indexOf(id),j=i+offset;if(i<0||j<0||j>=out.length)return ids;[out[i],out[j]]=[out[j],out[i]];return out}
export function playbackList(song:Track,list:Track[]){return song.provider==='radio'?[song.id]:list.filter(t=>t.provider!=='radio'&&!t.url.startsWith('missing:')).map(t=>t.id)}
