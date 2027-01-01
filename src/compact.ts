import type {Surfaces} from './GlassSettings';
import type {RepeatMode} from './player';
import type {ThemeId} from './themes';
export type PlayerCommand={type:'toggle'|'previous'|'next'|'mute'|'shuffle'|'repeat'}|{type:'seek'|'volume';value:number};
export interface PlaybackSnapshot{
 trackId?:string;surfaces:Surfaces;animations:boolean;theme:ThemeId;title:string;hasTrack:boolean;source?:string;seekable?:boolean;playing:boolean;position:number;duration:number;volume:number;muted:boolean;shuffle:boolean;repeat:RepeatMode;
 colors:{bg:string;panel:string;edge:string;text:string;muted:string;accent:string;accentInk:string};mode:'light'|'dark';
}
export interface CompactBridge{
 publish:(state:PlaybackSnapshot)=>void;
 onCommand:(callback:(command:PlayerCommand)=>void)=>()=>void;
 getState:()=>Promise<PlaybackSnapshot|null>;
 onState:(callback:(state:PlaybackSnapshot)=>void)=>()=>void;
 command:(command:PlayerCommand)=>void;
 openMini:()=>void;
 minimizeMini:()=>void;
 restore:()=>void;
 close:()=>void;
 expand:(expanded:boolean)=>void;
 setIslandEnabled:(enabled:boolean)=>void;
}
declare global{interface Window{kaisonicCompact?:CompactBridge}}
