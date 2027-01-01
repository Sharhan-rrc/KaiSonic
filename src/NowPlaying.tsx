import {details} from './Listening';
import {memo} from 'react';
import {Music2,ArrowUp,ArrowDown,X} from 'lucide-react';
import {sourceLabel,type Track} from './player';
import type {ThemeId} from './themes';
import ThemeArtwork from './ThemeArtwork';
import SkipFifteen from './SkipFifteen';
interface Props{program:string;animations:boolean;playing:boolean;theme:ThemeId;track?:Track;position:number;duration:number;queue:Track[];onSeek:(value:number)=>void;onSelect:(id:string)=>void;onMove:(id:string,offset:number)=>void;onRemove:(id:string)=>void;onClear:()=>void;onBrowse:()=>void}
export default function NowPlaying({program,animations,playing,theme,track,position,duration,queue,onSeek,onSelect,onMove,onRemove,onClear,onBrowse}:Props){
 const ready=Boolean(track&&duration>0&&!track.provider);
 const seek=(value:number)=>{if(ready)onSeek(Math.max(0,Math.min(duration,value)));};
 return <section className="now-playing"><div className={'now-playing-feature theme-experience experience-'+theme}>{animations&&<ThemeArtwork key={track?.id+theme} theme={theme} position={position} duration={duration} playing={playing} onSeek={ready?seek:undefined}/>}<div className="experience-details"><h2>{track?.title??'Nothing playing'}</h2><p>{track?details(track):'Select a song from My Music to begin.'}</p>{!track&&<button className="secondary" onClick={onBrowse}>Choose music</button>}{track?.provider&&<p>Streaming · Seeking unavailable</p>}{program&&track?.provider==='radio'&&<p>{program}</p>}<div className="seek-buttons"><SkipFifteen direction="back" disabled={!ready} onClick={()=>seek(position-15)}/><SkipFifteen direction="forward" disabled={!ready} onClick={()=>seek(position+15)}/></div></div></div><QueuePanel queue={queue} currentId={track?.id} onSelect={onSelect} onMove={onMove} onRemove={onRemove} onClear={onClear}/></section>;
}

const QueuePanel=memo(function QueuePanel({queue,currentId,onSelect,onMove,onRemove,onClear}:{queue:Track[];currentId:string|undefined;onSelect:(id:string)=>void;onMove:(id:string,offset:number)=>void;onRemove:(id:string)=>void;onClear:()=>void}){
 const current=queue.findIndex(t=>t.id===currentId),upcoming=queue.slice(current+1);
 return <section className="queue-panel" aria-label="Playback queue"><div className="home-section-head"><h2>Playback queue</h2><button className="secondary" disabled={!upcoming.length} onClick={onClear}>Clear upcoming</button></div>{current>=0&&<p>Now playing: <strong>{queue[current].title}</strong></p>}<h3>Up next ({upcoming.length})</h3>{!currentId&&upcoming.length>0&&<button className="primary" onClick={()=>onSelect(upcoming[0].id)}>Play queue</button>}{!upcoming.length?<p>No tracks queued yet. Use Play next or Add to queue from your music or search results.</p>:<ol className="queue-list">{upcoming.map((t,i)=><li key={t.id}><button className="track" disabled={t.url.startsWith('missing:')} onClick={()=>onSelect(t.id)}><span className="track-art"><Music2 aria-hidden="true"/></span><span><strong>{t.title}</strong><small>{t.url.startsWith('missing:')?'Unavailable':sourceLabel(t)}</small></span></button><span className="reorder-actions"><button className="icon" aria-label={'Move up queued '+t.title} disabled={i===0} onClick={()=>onMove(t.id,-1)}><ArrowUp/></button><button className="icon" aria-label={'Move down queued '+t.title} disabled={i===upcoming.length-1} onClick={()=>onMove(t.id,1)}><ArrowDown/></button><button className="icon" aria-label={'Remove queued '+t.title} onClick={()=>onRemove(t.id)}><X/></button></span></li>)}</ol>}</section>
});
