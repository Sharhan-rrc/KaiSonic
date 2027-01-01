import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Ellipsis} from 'lucide-react';

export default function ActionMenu({label,children}:{label:string;children:ReactNode}){
 const ref=useRef<HTMLDetailsElement>(null);
 const [open,setOpen]=useState(false);
 function close(restoreFocus=false){
  const menu=ref.current;
  if(!menu)return;
  menu.open=false;
  if(restoreFocus)menu.querySelector('summary')?.focus({preventScroll:true});
 }
 useLayoutEffect(()=>{
  const menu=ref.current;
  if(!open||!menu)return;
  const panel=menu.querySelector('div')!;
  const main=menu.closest('main');
  function place(){
   if(!menu?.open)return;
   const bounds=main?.getBoundingClientRect();
   const anchor=menu.getBoundingClientRect();
   const above=anchor.top-(bounds?.top??0)-10;
   const below=(bounds?.bottom??window.innerHeight)-anchor.bottom-10;
   const up=below<panel.scrollHeight+2&&above>below;
   panel.style.top=up?'auto':'calc(100% + 4px)';
   panel.style.bottom=up?'calc(100% + 4px)':'auto';
   panel.style.maxHeight=Math.max(0,up?above:below)+'px';
  }
  const outside=(event:Event)=>{if(!menu.contains(event.target as Node))close()};
  place();
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside);
  window.addEventListener('resize',place);
  main?.addEventListener('scroll',place);
  return ()=>{
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside);
   window.removeEventListener('resize',place);
   main?.removeEventListener('scroll',place);
  };
 },[open]);
 return <details ref={ref} className="track-menu" data-song-menu
  onToggle={e=>setOpen(e.currentTarget.open)}
  onKeyDown={e=>{if(e.key==='Escape'&&ref.current?.open){e.preventDefault();close(true)}}}>
  <summary aria-label={label} title={label}><Ellipsis aria-hidden="true"/></summary>
  <div onClick={e=>{if((e.target as Element).closest('button'))close(true)}}
   onChange={e=>{if((e.target as Element).tagName==='SELECT')close(true)}}>{children}</div>
 </details>
}
