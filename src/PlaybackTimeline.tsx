import {formatTime} from './player';

interface Props {
 position:number;
 duration:number;
 ready:boolean;
 seekable?:boolean;
 onSeek:(value:number)=>void;
 variant?:'main'|'compact'|'island';
}

// The only seek control, shared by every desktop surface.
export default function PlaybackTimeline({position,duration,ready,seekable=true,onSeek,variant='main'}:Props){
 const max=duration>0&&Number.isFinite(duration)?duration:1;
 const value=Math.max(0,Math.min(max,Number.isFinite(position)?position:0));
 const canSeek=ready&&duration>0&&seekable;
 const seek=(next:number)=>{if(canSeek)onSeek(Math.max(0,Math.min(max,next)))};
 const showTimes=variant!=='island';
 return <div className={variant==='main'?'timeline':variant==='island'?'compact-timeline island-timeline':'compact-timeline'}>
  {showTimes&&<span aria-hidden="true">{formatTime(ready&&duration<=0?position:value)}</span>}
  <input type="range" aria-label="Playback position" aria-valuetext={duration>0?formatTime(value)+' of '+formatTime(duration):formatTime(position)+' elapsed'} min={0} max={max} step={.1} value={value} disabled={!canSeek} onInput={e=>seek(Number(e.currentTarget.value))} onChange={()=>{}} onKeyDown={e=>{
   const targets:Record<string,number>={ArrowLeft:value-5,ArrowDown:value-5,ArrowRight:value+5,ArrowUp:value+5,PageDown:value-15,PageUp:value+15,Home:0,End:max};
   if(Object.hasOwn(targets,e.key)){e.preventDefault();seek(targets[e.key]);}
  }}/>
  {showTimes&&<span aria-hidden="true">{ready&&duration<=0?'—':formatTime(duration)}</span>}
 </div>;
}