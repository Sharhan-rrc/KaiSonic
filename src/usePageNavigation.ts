import {useCallback,useLayoutEffect,useRef,useState} from 'react';
export const pageNames=['Home','Discover','Themes','My Music','Settings','Now Playing'] as const;
export type Page=typeof pageNames[number];
export function usePageNavigation(){
 const [page,update]=useState<Page>('Home');
 const main=useRef<HTMLElement>(null),active=useRef<Page>('Home'),previous=useRef<Page>('Home');
 const positions=useRef(new Map<Page,number>());
 const navigate=useCallback((next:Page)=>{
  if(next===active.current)return;
  if(main.current)positions.current.set(active.current,main.current.scrollTop);
  active.current=next;update(next);
 },[]);
 useLayoutEffect(()=>{
  if(previous.current===page)return;previous.current=page;
  if(main.current){main.current.scrollTop=positions.current.get(page)??0;main.current.focus({preventScroll:true});}
 },[page]);
 return {page,navigate,main};
}
