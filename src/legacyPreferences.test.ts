import {describe,it,expect} from 'vitest';
import {mergeLegacyPreferences} from './legacyPreferences';
describe('legacy settings migration',()=>{
 it('merges identity based favorites and playlists without overwriting current preferences',()=>{
  const store=new Map([['kaisonic.favorites','["new"]'],['kaisonic.playlists','[{"id":"p","name":"Current","tracks":["new"]}]'],['kaisonic.mode','dark']]);
  const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v)}};
  mergeLegacyPreferences(storage,{'kaisonic.favorites':'["old","new"]','kaisonic.playlists':'[{"id":"p","name":"Old","tracks":["old"]}]','kaisonic.mode':'light','kaisonic.islandEnabled':'false'});
  expect(JSON.parse(store.get('kaisonic.favorites')!)).toEqual(['new','old']);
  expect(JSON.parse(store.get('kaisonic.playlists')!)).toEqual([{id:'p',name:'Current',tracks:['new','old']}]);
  expect(store.get('kaisonic.mode')).toBe('dark');
  expect(store.get('kaisonic.islandEnabled')).toBe('false');
  store.set('kaisonic.favorites','[]');
  mergeLegacyPreferences(storage,{'kaisonic.favorites':'["old"]'});
  expect(store.get('kaisonic.favorites')).toBe('[]');
 });
});
