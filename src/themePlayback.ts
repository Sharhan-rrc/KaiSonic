export function progressFraction(position:number,duration:number):number {
 if(!Number.isFinite(position)||!Number.isFinite(duration)||duration<=0)return 0;
 return Math.max(0,Math.min(1,position/duration));
}
export function sunsetSunY(position:number,duration:number):number {
 return 18+82*progressFraction(position,duration);
}

export type SceneSize='full'|'mini'|'island';
// A song's visual story advances at a resolution appropriate to its surface.
// Transport position remains exact, and a paused/finished scene is never rounded.
export function sceneProgress(position:number,duration:number,playing:boolean,size:SceneSize):number{
 const p=progressFraction(position,duration);
 if(!playing||p===0||p===1)return p;
 const steps=size==='full'?240:size==='mini'?120:60;
 return Math.min(1-1/steps,Math.floor(p*steps)/steps);
}