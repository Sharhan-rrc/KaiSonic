import {persist} from './library';
import {Cover,read} from './Listening';
import {memo,useMemo,useRef,useState} from 'react';
import {Heart,Pause,Play,Clock,Music2,ListMusic,Pin,ArrowLeft} from 'lucide-react';
import {sourceLabel,type Track} from './player';
import type {Playlist} from './library';

interface Props {
 tracks:Track[];recent:string[];favorites:Set<string>;playlists:Playlist[];currentId:string|null;playing:boolean;
 play:(track:Track,list:Track[])=>void;favorite:(id:string)=>void;
 openLibrary:(filter:string)=>void;discover:()=>void;
}
const words=(title:string)=>title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2);
export default memo(function HomeMusic({tracks,recent,favorites,playlists,currentId,playing,play,favorite,openLibrary,discover}:Props){
 const [pins,setPins]=useState(()=>read<string[]>('pins',[]));
 const [history,setHistory]=useState(false);
 const [historyLimit,setHistoryLimit]=useState(24);
 // Keep the current recommendations stable while listening; refresh when Home is revisited.
 const initialRecent=useRef(new Set(recent));
 const {liked,recommended,recentTracks}=useMemo(()=>{
  const byId=new Map(tracks.map(t=>[t.id,t]));
  const liked=tracks.filter(t=>favorites.has(t.id));
  const saved=new Set([...favorites,...playlists.flatMap(p=>p.tracks)]);
  const played=initialRecent.current;
  const interest=new Set([...saved].flatMap(id=>words(byId.get(id)?.title??'')));
  const recommended=tracks.filter(t=>!t.provider&&!t.url.startsWith('missing:')&&!saved.has(t.id)&&!played.has(t.id))
   .map((t,i)=>({t,i,score:words(t.title).filter(w=>interest.has(w)).length}))
   .sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,6).map(x=>x.t);
  const recentTracks=recent.map(id=>byId.get(id)).filter((t):t is Track=>!!t);
  return {liked,recommended,recentTracks};
 },[tracks,recent,favorites,playlists]);
 function songs(list:Track[],limit:number){
  return <ul className="home-songs">{list.slice(0,limit).map(t=>{
   const active=t.id===currentId&&playing,liked=favorites.has(t.id);
   return <li key={t.id} data-current={t.id===currentId}>
    <button className="home-play" aria-label={(active?'Pause ':'Play ')+t.title} disabled={t.url.startsWith('missing:')} onClick={()=>play(t,list)}>
     <span className="home-thumbnail" aria-hidden="true">{t.cover&&<Cover key={t.id} track={t}/>}<span className="home-transport">{active?<Pause/>:<Play/>}</span></span><div className="home-song-copy"><strong title={t.title}>{t.title}</strong>{t.url.startsWith('missing:')?<small>Unavailable</small>:(t.artist||t.provider)&&<small>{t.artist||sourceLabel(t)}</small>}</div>
    </button>
    <button className="icon" aria-pressed={liked} aria-label={(liked?'Remove from':'Add to')+' favorites: '+t.title} onClick={()=>favorite(t.id)}><Heart fill={liked?'currentColor':'none'}/></button>
   </li>
  })}</ul>
 }
 const leadWithSongs=!liked.length&&!playlists.length&&recommended.length>0;
 const recommendations=<section aria-label="Recommended for you" className="home-section"><div className="home-section-head"><h2>Recommended for you</h2><button className="secondary" onClick={discover}>Discover music</button></div>
     {recommended.length?<><p className="home-description">Explore unplayed songs from your local library.</p>{songs(recommended,6)}</>:<div className="home-empty"><Music2 aria-hidden="true"/><p>No more unplayed local songs. Add music or explore Discover.</p></div>}
    </section>;
 return <section className="home-music">
  {history?<><div className="home-section-head"><h2>Recently played</h2><button className="secondary" onClick={()=>setHistory(false)}><ArrowLeft aria-hidden="true"/> Back to Home</button></div>
    {recentTracks.length?songs(recentTracks,historyLimit):<p className="home-description">No listening history yet.</p>}
    {recentTracks.length>historyLimit&&<button className="secondary" onClick={()=>setHistoryLimit(n=>n+24)}>Show more</button>}
   </>:<>
    <div className="home-welcome"><div><h2>Your music, your space.</h2><p>Pick up with your favorites or find something new.</p></div><button className="secondary" onClick={()=>setHistory(true)}><Clock aria-hidden="true"/> Recently played</button></div>
    {leadWithSongs&&recommendations}
    <section aria-label="Favorites" className="home-section"><div className="home-section-head"><h2>Favorites</h2>{liked.length>0&&<button className="secondary" onClick={()=>openLibrary('favorites')}>View all favorites</button>}</div>
     {liked.length?songs(liked,6):<div className="home-empty"><Heart aria-hidden="true"/><p>Like songs to keep them here.</p><button className="secondary" onClick={()=>openLibrary('all')}>My Music</button></div>}
    </section>
    <section aria-label="Your playlists" className="home-section"><div className="home-section-head"><h2>Your playlists</h2><button className="secondary" onClick={()=>openLibrary('all')}>Manage playlists</button></div>
     {playlists.length?<ul className="home-playlists">{[...playlists].sort((a,b)=>Number(pins.includes(b.id))-Number(pins.includes(a.id))).map(p=><li key={p.id}><button className="home-playlist" onClick={()=>openLibrary(p.id)}><span aria-hidden="true"><ListMusic/></span><div><strong title={p.name}>{p.name}</strong><small>{p.tracks.length} {p.tracks.length===1?'track':'tracks'}</small></div></button><button className="icon pin" title={pins.includes(p.id)?'Unpin playlist':'Pin playlist'} aria-pressed={pins.includes(p.id)} aria-label={(pins.includes(p.id)?'Unpin ':'Pin ')+p.name} onClick={()=>{const next=pins.includes(p.id)?pins.filter(id=>id!==p.id):[...pins,p.id];setPins(next);persist('kaisonic.pins',next)}}><Pin aria-hidden="true" fill={pins.includes(p.id)?'currentColor':'none'}/></button></li>)}</ul>:<div className="home-empty"><ListMusic aria-hidden="true"/><p>Create a playlist to group songs you love.</p></div>}
    </section>
    {!leadWithSongs&&recommendations}
   </>}
 </section>;
});
