import {useEffect,useRef,useState} from 'react';
import {Music2} from 'lucide-react';
import {formatTime,type Track} from './player';
import {backupRequest,nativeAudio,runtime} from './rustBridge';

export function details(t:Track){
 return [t.artist,t.album,t.version,t.duration?formatTime(t.duration):'',t.provider==='radio'?'Radio Browser · Live':t.provider?'Audius · Online':'Local audio'].filter(Boolean).join(' · ')
}
export function Cover({track}:{track?:Track}){
 const ref=useRef<HTMLSpanElement>(null);
 const [image,setImage]=useState('');
 useEffect(()=>{
  setImage('');
  if(!track?.cover||!runtime||!ref.current)return;
  let active=true;
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)){
    observer.disconnect();
    void runtime?.core.invoke<string|null>('cover',{id:track.id}).then(src=>{if(active&&src)setImage(src)}).catch(()=>{});
   }
  });
  observer.observe(ref.current);
  return ()=>{active=false;observer.disconnect()}
 },[track?.id,track?.cover]);
 return <span ref={ref} className="track-art">{image?<img alt="" src={image} onError={()=>setImage('')}/>:<Music2 aria-hidden="true"/>}</span>
}
export function read<T>(key:string,fallback:T):T{
 try{return JSON.parse(localStorage.getItem('kaisonic.'+key)??'null')??fallback}catch{return fallback}
}
export function Lyrics({id}:{id:string}){
 const [error,setError]=useState('');
 const [lyrics,setLyrics]=useState(()=>read('lyrics.'+id,''));
 return <details className="listening"><summary>Lyrics</summary>
 <label>Open your own text or LRC file <input type="file" accept=".txt,.lrc" onChange={async e=>{
 const f=e.target.files?.[0];if(!f)return;
 if(f.size>128000){setError('Choose a file under 128 KB.');return}
 try{const text=await f.text();setLyrics(text);localStorage.setItem('kaisonic.lyrics.'+id,JSON.stringify(text));setError('')}catch{setError('Could not save this file on this device.')}
 }}/></label>{error&&<p role="alert">{error}</p>}<pre>{lyrics}</pre>
 {lyrics&&<button className="secondary" onClick={()=>{localStorage.removeItem('kaisonic.lyrics.'+id);setLyrics('')}}>Detach lyrics</button>}</details>
}
export function Listening({flags,change,busy}:{flags:number;change:(v:number)=>void;busy:boolean}){
 const [devices,setDevices]=useState<string[]>([]),[ids,setIds]=useState<string[]>([]);
 const [output,setOutput]=useState(()=>read('output',''));
 const [pending,setPending]=useState(''),[message,setMessage]=useState(''),[saving,setSaving]=useState(false);
 const refresh=()=>runtime?.core.invoke<string[]>('outputs').then(setDevices).catch(()=>setMessage('Unable to list devices.'));
 useEffect(()=>{if(runtime){void refresh();void backupRequest<string[]>('list').then(setIds).catch(e=>setMessage(String(e))) }},[]);
 async function backup(id=''){
  setSaving(true);
  try{
   if(id){
    const prefs=await backupRequest<Record<string,string>>('restore',id);
    for(const k of Object.keys(localStorage))if(k.startsWith('kaisonic.')&&!(k in prefs))localStorage.removeItem(k);
    for(const [k,v] of Object.entries(prefs))if(k.startsWith('kaisonic.'))localStorage.setItem(k,v);
    location.reload();return
   }
   const saved=await backupRequest<string>('save');setIds(old=>[saved,...old]);setMessage('Backup saved on this device.')
  }catch(e){setMessage(String(e))}finally{setSaving(false)}
 }
 return <section className="listening"><h3>Playback</h3>
 <p>Use Space to play or pause and Alt + Left or Right to skip tracks outside text fields. Media controls depend on Windows and your device.</p>
 {runtime&&<>
 <div className="bulk-actions"><label>Audio output <select value={output} onChange={e=>{const v=e.target.value;setOutput(v);localStorage.setItem('kaisonic.output',JSON.stringify(v));void nativeAudio?.output(v).catch(e=>setMessage(String(e)))}}>
 <option value="">Windows default</option>{output&&!devices.includes(output)&&<option value={output}>{output} (offline)</option>}{devices.map((d,i)=><option key={i}>{d}</option>)}</select></label><button className="secondary" onClick={refresh}>Refresh devices</button></div>
 <p>Changing outputs reconnects active streams. Tone and automatic volume settings apply when a track opens.</p>
 {['Automatic volume leveling','Reduce bass','Reduce treble','Crossfade local songs for up to 3 seconds'].map((s,i)=><label key={s}><input type="checkbox" checked={!!(flags&(1<<i))} onChange={()=>change(flags^(1<<i))}/> {s}</label>)}
 <button className="secondary" onClick={()=>void runtime?.core.invoke('player',{action:'reset_positions',value:null}).then(()=>setMessage('Compact windows will open at their default positions.')).catch(e=>setMessage(String(e)))}>Reset compact window positions</button>
 <h3>Library backups</h3><p>Copies in .runtime/backups include playlists, favorites, history, searches, preferences and source references. Keep your original audio files separately.</p>
 <fieldset disabled={busy||saving} className="bulk-actions"><legend>Local copies</legend><button className="secondary" onClick={()=>void backup()}>Create backup</button>
 {ids.length>0&&<label>Restore from <select value={pending} onChange={e=>setPending(e.target.value)}><option value="">Choose a backup</option>{ids.map(id=><option key={id} value={id}>{new Date(Number(id)).toLocaleString()}</option>)}</select></label>}
 {pending&&<><p>Restore these lists and preferences and reload KaiSonic? A safety copy of the current library will be kept.</p><button className="secondary" onClick={()=>void backup(pending)}>Confirm restore</button><button className="secondary" onClick={()=>setPending('')}>Cancel</button></>}</fieldset>
 <p role="status">{message}</p></>}
 </section>
}
