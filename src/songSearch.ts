export type SongHint={id:string;title:string;artist:string;album:string;rank:number};
export const normalize=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/['’]s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export function catalogQuery(s:string){
 return s.replace(/['’]s\b/gi,'').replace(/\s+by\s+/gi,' ').replace(/\s+/g,' ').trim();
}

// One insertion, deletion, substitution or adjacent transposition on longer words.
function close(a:string,b:string){
 if(a===b)return true;
 if(Math.min(a.length,b.length)<4||Math.abs(a.length-b.length)>1)return false;
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 if(a.length!==b.length)return a.slice(i+Number(a.length>b.length))===b.slice(i+Number(b.length>a.length));
 return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
}
export function relevance(query:string,title:string,artist='',extra=''){
 const name=normalize(title),by=normalize(artist),full=[name,by,normalize(extra)].join(' ');
 if(!query)return 0;
 if(query===name||query===by+' '+name||query===name+' '+by)return 100;
 const words=full.split(' ');
 let score=80;
 for(const token of query.split(' ')){
  if(words.includes(token))continue;
  if(full.includes(token)){score-=5;continue}
  if(!words.some(word=>close(token,word)))return 0;
  score-=10;
 }
 return Math.max(1,score);
}
export function suggestions(text:string,rows:SongHint[]){
 const q=normalize(catalogQuery(text)),seen=new Set<string>();
 return rows.map(song=>({song,score:relevance(q,song.title,song.artist)}))
  .filter(x=>x.score>0)
  .sort((a,b)=>b.score-a.score||b.song.rank-a.song.rank)
  .filter(({song})=>{const key=normalize(song.title)+'|'+normalize(song.artist);if(seen.has(key))return false;seen.add(key);return true})
  .slice(0,3).map(x=>x.song);
}
export function sameLabels(h:SongHint,title:string,artist=''){
 return normalize(h.title)===normalize(title)&&normalize(h.artist)===normalize(artist);
}
