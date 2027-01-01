import type {ThemeId} from './themes';
export function rotaryTheme(theme:ThemeId){return theme==='vinyl'||theme==='aurora'||theme==='cosmos'}
// Unwrap the atan2 seam so crossing twelve/nine o'clock never jumps across the track.
export function angularDelta(from:number,to:number){return Math.atan2(Math.sin(to-from),Math.cos(to-from))}
