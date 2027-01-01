import {memo,useRef,useState,type PointerEvent,type MouseEvent} from 'react';
import type {ThemeId} from './themes';
import Journey from './Journey';
import {progressFraction,sceneProgress,type SceneSize} from './themePlayback';
import {angularDelta,rotaryTheme} from './themeGestures';

type Props={theme:ThemeId;position:number;duration:number;playing:boolean;size?:SceneSize;onSeek?:(value:number)=>void};
type Drag={id:number;x:number;y:number;angle:number;value:number;moved:boolean;lastSent:number};

// Pointer gestures are an alternate input for the existing timeline, never another slider.
export default memo(function ThemeArtwork({theme,position,duration,playing,size='full',onSeek}:Props){
 const drag=useRef<Drag|null>(null);
 const suppressClick=useRef(false);
 const [preview,setPreview]=useState<number|null>(null);
 const interactive=Boolean(onSeek&&duration>0),rotary=rotaryTheme(theme);
 const current=preview??position;
 const fraction=theme==='vinyl'?progressFraction(current,duration):sceneProgress(current,duration,preview===null&&playing,size);
 function angle(e:PointerEvent<HTMLDivElement>){const r=e.currentTarget.getBoundingClientRect();return Math.atan2(e.clientY-r.top-r.height/2,e.clientX-r.left-r.width/2)}
 function down(e:PointerEvent<HTMLDivElement>){
  if(!interactive||e.button!==0||!e.isPrimary)return;
  suppressClick.current=false;
  e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
  drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,angle:angle(e),value:position,moved:false,lastSent:0};
 }
 function move(e:PointerEvent<HTMLDivElement>){
  const d=drag.current;if(!d||d.id!==e.pointerId)return;
  e.stopPropagation();
  if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
  const next=angle(e),delta=angularDelta(d.angle,next);d.angle=next;
  d.moved=true;suppressClick.current=true;
  if(rotary)d.value=Math.max(0,Math.min(duration,d.value+delta/(2*Math.PI)*duration));
  else{const r=e.currentTarget.getBoundingClientRect();d.value=progressFraction(e.clientX-r.left,r.width)*duration;}
  setPreview(d.value);
  // Bound native seeks during a drag; always commit the exact final value on release.
  if(performance.now()-d.lastSent>=100){onSeek?.(d.value);d.lastSent=performance.now();}
 }
 function finish(e:PointerEvent<HTMLDivElement>,cancelled=false){
  const d=drag.current;if(!d||d.id!==e.pointerId)return;
  // Pointer-up carries the authoritative endpoint even if a final move was coalesced.
  if(!cancelled&&d.moved)move(e);
  e.stopPropagation();drag.current=null;
  if(!cancelled&&d.moved)onSeek?.(d.value);
  setPreview(null);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
 }
 const events={onPointerDown:down,onPointerMove:move,onPointerUp:(e:PointerEvent<HTMLDivElement>)=>finish(e),onPointerCancel:(e:PointerEvent<HTMLDivElement>)=>finish(e,true),onLostPointerCapture:()=>{drag.current=null;setPreview(null)},onClick:(e:MouseEvent)=>{if(suppressClick.current){e.stopPropagation();suppressClick.current=false}}};
 const hint=interactive?(rotary?'Rotate clockwise to fast-forward; anticlockwise to rewind.':'Drag left or right to seek.')+' Keyboard: use the playback timeline below.':undefined;
 if(theme==='vinyl')return <div {...events} className={'vinyl-control vinyl-'+size} data-theme-player="vinyl" data-interactive={interactive} data-progress={fraction} title={hint} aria-hidden="true"><div className="vinyl-disc" style={{transform:'rotate('+(current*12%360)+'deg)'}}><span className="vinyl-label"><span className="record-mark" style={{maskImage:'url('+import.meta.env.BASE_URL+'kaisonic-mark.png)'}}/></span><i/></div></div>;
 return <div {...events} className={'theme-visual seek-'+theme+' seek-'+size} data-theme-player={theme} data-interactive={interactive} data-progress={fraction} title={hint} aria-hidden="true"><div className="theme-artwork"><Journey theme={theme} p={fraction} size={size}/></div></div>;
});
