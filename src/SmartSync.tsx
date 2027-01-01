import {useEffect,useRef,useState} from 'react';
import type {Track} from './player';
import type {ImportResult} from './library';
import {persist} from './library';
import {read} from './Listening';
import {runtime} from './rustBridge';

const interval=15*60*1000;
type Report={message:string;offline:string[]};
export function syncReport(previous:Track[],result:ImportResult):Report{
 const lost=new Set(previous.filter(t=>t.url.startsWith('missing:')).map(t=>t.id));
 const recovered=result.tracks.filter(t=>lost.has(t.id)&&t.url.startsWith('native:')).length;
 const missing=result.tracks.filter(t=>t.url.startsWith('missing:')).length;
 const {added,duplicate,errors,skipped}=result.counts;
 const message=(result.cancelled?'Stopped. ':'')+'Added '+added+' · recovered '+recovered+' · missing '+missing+
  ' · unchanged or duplicate '+duplicate+' · skipped '+skipped+' · errors '+errors;
 return {message,offline:result.offlineFolders??[]}
}
export function useSmartSync(enabled:boolean,ready:boolean,run:()=>Promise<void>){
 const action=useRef(run);action.current=run;
 useEffect(()=>{
  if(!enabled||!ready||!runtime)return;
  let disposed=false;
  const schedule=async()=>{
   if(disposed)return;
   try{await action.current()}finally{if(!disposed)task=window.setTimeout(schedule,interval)}
  };
  let task=window.setTimeout(schedule,3000);
  return ()=>{disposed=true;window.clearTimeout(task)}
 },[enabled,ready])
}
export function useSyncOptions(){
 const [automatic,setAutomatic]=useState(()=>read<boolean>('smartSync',false)===true);
 const [report,setReport]=useState<Report|null>(null);
 function toggle(value:boolean){persist('kaisonic.smartSync',value);setAutomatic(value)}
 return {automatic,toggle,report,setReport}
}
export function SmartSync({automatic,toggle,report,missing,viewMissing}:{automatic:boolean;toggle:(v:boolean)=>void;report:Report|null;missing:number;viewMissing:()=>void}){
 return <div className="smart-sync">
  <label><input type="checkbox" checked={automatic} onChange={e=>toggle(e.target.checked)}/> Smart Sync</label>
  <small>Checks local folders at startup and every 15 minutes.</small>
  {report&&<p role="status">{report.message}</p>}
  {report?.offline.length?<details><summary>Unavailable folders ({report.offline.length})</summary><ul>{report.offline.map(path=><li key={path}>{path}</li>)}</ul></details>:null}
  {(missing>0||!!report?.offline.length)&&<p>Reconnect the drive and choose Sync folders, or use Add folders if your music moved. Favorites and playlists stay saved.</p>}
  {missing>0&&<button className="secondary" onClick={viewMissing}>Review missing files ({missing})</button>}
 </div>
}
export function CheckSource({track,find}:{track:Track;find:()=>void}){
 const [status,setStatus]=useState(''),[pending,setPending]=useState(false);
 async function check(){
  setPending(true);setStatus('');
  try{
   await runtime!.core.invoke('check_source',{id:track.id});
   setStatus('Listed as playable. Playback will verify access again.')
  }catch(e){setStatus(typeof e==='string'?e:'Could not check this source. Try again later.')}
  finally{setPending(false)}
 }
 return <div className="source-check">
  <button className="secondary" disabled={pending} onClick={()=>void check()}>{pending?'Checking…':'Check source'}</button>
  {status&&<><p role="status">{status}</p><button className="secondary" onClick={find}>Find other versions</button></>}
 </div>
}
