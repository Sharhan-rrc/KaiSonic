import {describe,it,expect} from 'vitest';
import {localMatches,uniqueResults,failure,isLink} from './discovery';
import type {ProviderResult} from './rustBridge';
describe('unified discovery',()=>{
 it('ranks available local matches first and excludes provider titles',()=>{
  const list=[{id:'missing',title:'Cafe',url:'missing:x'},{id:'long',title:'Cafe Nights',url:'native:x'},{id:'exact',title:'Caf\u00e9',url:'native:y'},{id:'remote',title:'Cafe',url:'online:x',provider:'audius' as const}];
  expect(localMatches(list,'cafe').map(t=>t.id)).toEqual(['exact','long','missing']);
 });
 it('requires every query word without equating titles with identity',()=>{
  expect(localMatches([{id:'a',title:'Evening Rain',url:'native:a'},{id:'b',title:'Rain Evening',url:'native:b'}],'evening rain').map(t=>t.id)).toEqual(['a','b']);
 });
 it('deduplicates exact provider identities but preserves different providers',()=>{
  const item:ProviderResult={id:'same',provider:'audius',title:'Example',detail:'',playable:true,reason:''};
  expect(uniqueResults([item,{...item},{...item,provider:'radio'}])).toHaveLength(2);
 });
 it('preserves structured errors and recognizes link-shaped input',()=>{
  const error={code:'rate_limit',message:'Wait',retryAfterSeconds:30};expect(failure(error)).toBe(error);
  expect(failure('Disconnected').message).toBe('Disconnected');expect(isLink('https://audius.co/artist/song')).toBe(true);expect(isLink('www.audius.co/artist/song')).toBe(true);expect(isLink('Evening Rain')).toBe(false);
 });
});

import {suggestions,catalogQuery,sameLabels} from './songSearch';
describe('song intent',()=>{
 const song={title:'Blinding Lights',artist:'The Weeknd',album:'After Hours',id:'1',rank:500};
 const mix={...song,title:'Blinding Lights (Club Remix)',rank:900,id:'2'};
 it('prefers the exact title and keeps alternate artists separate',()=>{
  const alternate={...song,artist:'Other artist',rank:50,id:'3'};
  expect(suggestions('Blinding Lights',[mix,alternate,song,{...song,id:'4'}])).toEqual([song,alternate,mix]);
  expect(sameLabels(song,mix.title,mix.artist)).toBe(false);
 });
 it('matches possessives, missing letters, plurals and transpositions',()=>{
  for(const q of ["Weekend's Blinding Light",'Blidning Lights by Weekend','Blinding Light']){
   expect(suggestions(q,[song])).toEqual([song]);
   expect(localMatches([{...song,url:'native:1'}],q)).toHaveLength(1);
  }
  expect(catalogQuery("Weekend's Blinding Light")).toBe('Weekend Blinding Light');
  expect(suggestions('Blue Lights',[song])).toEqual([]);
 });
});
