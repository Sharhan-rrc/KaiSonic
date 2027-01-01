

const marker='kaisonic.legacyMigration.v1';
const listKeys=['kaisonic.favorites','kaisonic.recent'];
const objectKeys=['kaisonic.playlists','kaisonic.customThemes.v2'];
const scalarKeys=['kaisonic.mode','kaisonic.islandEnabled','kaisonic.animations','kaisonic.surfaces'];
function array(raw:string|null|undefined):unknown[]{
 try{const value=JSON.parse(raw??'[]');return Array.isArray(value)?value:[]}catch{return []}
}
function objects(raw:string|null|undefined):Record<string,unknown>[]{
 return array(raw).filter((item):item is Record<string,unknown>=>!!item&&typeof item==='object'&&typeof (item as Record<string,unknown>).id==='string');
}
export function mergeLegacyPreferences(storage:Pick<Storage,'getItem'|'setItem'>,legacy:Record<string,string>){
 if(storage.getItem(marker)==='done')return;
 for(const key of listKeys){
  if(!(key in legacy))continue;
  const items=[...array(storage.getItem(key)),...array(legacy[key])].filter((v):v is string=>typeof v==='string');
  storage.setItem(key,JSON.stringify([...new Set(items)]));
 }
 for(const key of objectKeys){
  if(!(key in legacy))continue;
  const merged=new Map<string,Record<string,unknown>>();
  for(const item of objects(legacy[key]))merged.set(item.id as string,item);
  for(const item of objects(storage.getItem(key))){
   const previous=merged.get(item.id as string);
   if(key==='kaisonic.playlists'&&previous){
    const tracks=[...(Array.isArray(item.tracks)?item.tracks:[]),...(Array.isArray(previous.tracks)?previous.tracks:[])].filter((v):v is string=>typeof v==='string');
    merged.set(item.id as string,{...previous,...item,tracks:[...new Set(tracks)]});
   }else merged.set(item.id as string,item);
  }
  storage.setItem(key,JSON.stringify([...merged.values()]));
 }
 for(const key of scalarKeys)if(key in legacy&&storage.getItem(key)===null)storage.setItem(key,legacy[key]);
 storage.setItem(marker,'done');
}