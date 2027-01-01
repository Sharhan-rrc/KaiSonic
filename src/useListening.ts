import {useEffect,useRef,useState} from 'react';
import {read} from './Listening';
import {nativeAudio,rust} from './rustBridge';
import {persist} from './library';
import type {Track,RepeatMode} from './player';

type Session={id:string|null;queue:string[];position:number;volume:number;muted:boolean;shuffle:boolean;repeat:RepeatMode};
export function useListening(session:Session,track:Track|undefined,playing:boolean,play:(v:boolean)=>void,previous:()=>void,next:()=>void){
 const [resume,setResume]=useState<Session|null>(()=>rust?read('session',null):null);
 const [timer,setTimer]=useState(0);
 const [flags,setFlags]=useState(()=>read('effects',0));
 const actions=useRef({previous,next,playing,track});
 actions.current={previous,next,playing,track};
 useEffect(()=>{persist('kaisonic.effects',flags);void nativeAudio?.effects(flags)},[flags]);
 useEffect(()=>{const output=read('output','');if(output)void nativeAudio?.output(output)},[]);
 useEffect(()=>{
  if(timer<=0)return;
  const task=setTimeout(()=>{play(false);setTimer(0)},Math.max(0,timer-Date.now()));
  return ()=>clearTimeout(task)
 },[timer]);
 const last=useRef('');
 useEffect(()=>{
  if(!rust)return;
  if(!track&&resume){
    if(!session.queue.length)return;
    setResume(null)
  }
  if(track&&resume)setResume(null);
  const key=JSON.stringify({...session,position:Math.floor(session.position/2),playing});
  if(last.current!==key){persist('kaisonic.session',session);last.current=key}
 },[session,track,resume,playing]);
 useEffect(()=>{
  function key(e:KeyboardEvent){
   if(e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]'))return;
   const a=actions.current;
   if(e.key==='MediaTrackNext'||e.altKey&&e.key==='ArrowRight')a.next();
   else if(e.key==='MediaTrackPrevious'||e.altKey&&e.key==='ArrowLeft')a.previous();
   else if(a.track&&(e.key==='MediaPlayPause'||e.code==='Space'&&!(e.target instanceof HTMLElement&&e.target.closest('button,summary,a'))))play(!a.playing);
   else return;
   e.preventDefault()
  }
  window.addEventListener('keydown',key);
  return ()=>window.removeEventListener('keydown',key)
 },[]);
 useEffect(()=>{
  if(!navigator.mediaSession||!track)return;
  const media=navigator.mediaSession;
  media.metadata=new MediaMetadata({title:track.title,artist:track.artist,album:track.album});
  media.playbackState=playing?'playing':'paused';
  media.setActionHandler('play',()=>play(true));media.setActionHandler('pause',()=>play(false));
  media.setActionHandler('nexttrack',()=>actions.current.next());media.setActionHandler('previoustrack',()=>actions.current.previous());
  return ()=>{media.metadata=null;media.playbackState='none';for(const key of ['play','pause','nexttrack','previoustrack'] as const)media.setActionHandler(key,null)}
 },[track,playing]);
 return {resume,setResume,timer,setTimer,flags,setFlags}
}
