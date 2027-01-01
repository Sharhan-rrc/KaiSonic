import {describe,it,expect} from 'vitest';
import {collectionIds,libraryView,enqueue,moveId,playbackList} from './collections';
const tracks=[{id:'local',title:'Local Song',url:'native:l'},{id:'old',title:'Tried Song',url:'online:o',provider:'audius' as const},{id:'radio',title:'A Station',url:'online:r',provider:'radio' as const},{id:'saved',title:'Saved Song',url:'online:s',provider:'audius' as const}];
describe('collection and queue behavior',()=>{
 it('keeps tried sources outside the collection without dropping their identities',()=>{
  const c=collectionIds(['saved'],new Set(['radio']),[]),view=(filter:string)=>libraryView(tracks,filter,c,new Set(['radio']),[],['old'],'','order');
  expect(view('all').list.map(t=>t.id)).toEqual(['local','radio','saved']);expect(view('history').list.map(t=>t.id)).toEqual(['old']);expect(view('indexed').total).toBe(4);expect(view('stations').list.map(t=>t.id)).toEqual(['radio']);
 });
 it('counts a playlist rather than the whole library and preserves its order',()=>{
  const playlists=[{id:'p',name:'Evening',tracks:['saved','local']}];
  const result=libraryView(tracks,'p',new Set(),new Set(),playlists,[],'','order');expect(result.total).toBe(2);expect(result.list.map(t=>t.id)).toEqual(['saved','local']);
  expect(libraryView(tracks,'p',new Set(),new Set(),playlists,[],'local','order').total).toBe(2);
 });
 it('moves explicit entries, inserts next after current, and does not mutate source arrays',()=>{
  const old=['a','b','c'];expect(enqueue(old,'c','a',true)).toEqual(['a','c','b']);expect(moveId(old,'b',1)).toEqual(['a','c','b']);expect(old).toEqual(['a','b','c']);expect(moveId(old,'a',-1)).toBe(old);
 });
 it('does not silently mix radio into a song queue',()=>{
  expect(playbackList(tracks[0],tracks)).toEqual(['local','old','saved']);expect(playbackList(tracks[2],tracks)).toEqual(['radio']);
 });
});

it('preserves the order of 10,000 playlist entries and history through a filter',()=>{
 const library=Array.from({length:10000},(_,i)=>({id:String(i),url:'native:'+i,title:'Song '+i}));
 const ids=library.map(t=>t.id).reverse();
 for(const scope of ['p','history']){
  const view=libraryView(library,scope,new Set(),new Set(),[{id:'p',name:'Big',tracks:ids}],ids,'Song 99','order');
  expect(view.total).toBe(10000);
  expect(view.list.map(t=>t.id)).toEqual(ids.filter(id=>id.startsWith('99')));
 }
});
