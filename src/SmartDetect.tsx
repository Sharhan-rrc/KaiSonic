import {useEffect,useRef,useState} from 'react';
import {AudioLines,FileAudio,Mic,Monitor,Play,Square,Link2} from 'lucide-react';
import {runtime} from './rustBridge';
import {formatTime,type Track} from './player';

type Source='file'|'mic'|'system';
type Result={status:'match'|'none'|'ambiguous';id:string|null;seconds:number;skipped:number};
export default function SmartDetect({tracks,onLocal,focusLink}:{tracks:Track[];onLocal:(track:Track,list:Track[])=>void;focusLink:()=>void}){
 const [open,setOpen]=useState(false);
 const [source,setSource]=useState<Source>('file');
 const [progress,setProgress]=useState('');
 const [error,setError]=useState('');
 const [result,setResult]=useState<Result|null>(null);
 const running=useRef(false);
 const toggle=useRef<HTMLButtonElement>(null);
 const track=result?.id?tracks.find(t=>t.id===result.id&&!t.url.startsWith('missing:')):undefined;
 function stop(){
  if(running.current)void runtime?.core.invoke('cancel_identify').catch(()=>setError('Could not stop detection. Recording ends automatically after 8 seconds.'));
 }
 useEffect(()=>{
  const hide=()=>{if(document.hidden)stop()};
  document.addEventListener('visibilitychange',hide);
  let disposed=false;
  const listener=runtime?.event.listen<string>('detect-progress',e=>{if(!disposed&&running.current)setProgress(e.payload)});
  return ()=>{disposed=true;stop();document.removeEventListener('visibilitychange',hide);void listener?.then(off=>off())};
 },[]);
 function reset(){setError('');setResult(null)}
 async function start(){
  if(!runtime||running.current)return;
  reset();running.current=true;
  setProgress(source==='file'?'Choose an audio file to compare…':'Recording '+(source==='mic'?'microphone':'system audio')+' for up to 8 seconds…');
  try{setResult(await runtime.core.invoke<Result>('identify',{mode:source}))}
  catch(e){setError(String(e))}
  finally{running.current=false;setProgress('')}
 }
 if(!runtime)return null;
 return <div className="smart-detect">
  <button ref={toggle} className="secondary" aria-expanded={open} onClick={()=>{stop();setOpen(!open);setSource('file');reset()}}><AudioLines aria-hidden="true"/> Smart Detect</button>
  {open&&<section aria-label="Smart Detect" className="panel" onKeyDown={event=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   if(running.current){stop();return}
   reset();setOpen(false);setSource('file');toggle.current?.focus();
  }}>
   <h3>Identify a song in My Music</h3>
   <p>Audio stays on this device. The first scan builds a local fingerprint cache for up to 10 minutes per song. Large libraries may take a while.</p>
   <div className="bulk-actions">
    {([['file','Audio clip',FileAudio],['mic','Microphone',Mic],['system','System audio',Monitor]] as const).map(([id,name,Icon])=>
     <button key={id} className="secondary" aria-pressed={source===id} disabled={!!progress} onClick={()=>{reset();setSource(id)}}><Icon aria-hidden="true"/>{name}</button>)}
    <button className="secondary" disabled={!!progress} onClick={()=>{setOpen(false);focusLink()}}><Link2 aria-hidden="true"/>Identify a link</button>
   </div>
   <p id="detect-consent">{source==='file'?'Choose a clear clip at least 1.5 seconds long. Only the first 12 seconds are compared.':(source==='mic'?'Your default microphone may pick up nearby conversations.':'On Windows, all sound on the default output may be captured, including calls.')+' Start only with permission. The recording is held in memory and discarded after analysis.'}</p>
   <button className={progress?'secondary':'primary'} aria-describedby="detect-consent" onClick={()=>running.current?stop():void start()}>
    {progress?<><Square aria-hidden="true"/>Stop detection</>:source==='file'?'Choose clip':'Start 8-second recording'}
   </button>
   <div role="status" aria-atomic="true">{progress||error|| (result&&<>
    <p>{result.status==='none'?'No confident match. Try a different part of the song.':result.status==='ambiguous'?'Several songs sound alike. Try a longer clip.':track?'Likely match near '+formatTime(result.seconds)+' · '+[track.title,track.artist].filter(Boolean).join(' — '):'The matched song is no longer available.'}</p>
    {result.skipped>0&&<p>Skipped {result.skipped} unavailable or unreadable tracks.</p>}
   </>)}</div>
   {track&&<button className="secondary" onClick={()=>onLocal(track,[track])}><Play aria-hidden="true"/>Play match</button>}
  </section>}
 </div>
}
