import type {Track} from './player';
import type {ProviderResult} from './rustBridge';
export type SearchScope='all'|'local'|'audius'|'radio';
export interface Wish{id:string;query:string;scope:SearchScope}
export interface ProviderFailure{code:string;message:string;retryAfterSeconds?:number|null}
export function failure(value:unknown):ProviderFailure{
 if(value&&typeof value==='object'&&'code' in value&&'message' in value&&typeof value.code==='string'&&typeof value.message==='string')return value as ProviderFailure;
 return {code:'connection',message:typeof value==='string'?value:'Unable to connect to this provider. Try again.'};
}
import {normalize,catalogQuery,relevance} from './songSearch';
export function localMatches(tracks:Track[],query:string){
 const q=normalize(catalogQuery(query));
 if(!q)return [];
 return tracks.filter(t=>!t.provider).map(t=>({t,score:relevance(q,t.title,t.artist,[t.album,t.version].join(' '))}))
  .filter(x=>x.score>0).sort((a,b)=>Number(a.t.url.startsWith('missing:'))-Number(b.t.url.startsWith('missing:'))||b.score-a.score||a.t.title.localeCompare(b.t.title))
  .slice(0,50).map(x=>x.t);
}
export function uniqueResults(items:ProviderResult[]){
 const seen=new Set<string>();return items.filter(r=>{const key=r.provider+':'+r.id;if(seen.has(key))return false;seen.add(key);return true});
}
export const isLink=(s:string)=>/^[a-z][a-z\d+.-]*:\/\//i.test(s.trim())||/^(?:www\.)?(?:audius\.co|radio-browser\.info)\//i.test(s.trim());
export function readWishes():Wish[]{
 const value:unknown=JSON.parse(localStorage.getItem('kaisonic.wishlist.v1')??'[]');
 if(!Array.isArray(value)||value.length>100||!value.every(v=>v&&typeof v.id==='string'&&typeof v.query==='string'&&v.query.length>=2&&v.query.length<=2048&&['all','local','audius','radio'].includes(v.scope)))throw Error('Unable to read the saved wishlist.');
 return value;
}
