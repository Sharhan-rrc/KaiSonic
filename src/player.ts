export type RepeatMode = 'off' | 'all' | 'one';
export interface Track { artist?:string;album?:string;version?:string;duration?:number;number?:string;disc?:string;cover?:boolean; id: string; title: string; url: string; provider?: 'audius'|'radio'; }
export const sourceLabel=(track:Track)=>track.provider==='audius'?'Audius · Online':track.provider==='radio'?'Radio Browser · Live':'Local audio';
export const nextRepeat = (mode: RepeatMode): RepeatMode => mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off';
export function nextIndex(current: number, count: number, repeat: RepeatMode, shuffle: boolean, random = Math.random): number | null {
  if (count === 0) return null;
  if (repeat === 'one') return current;
  if (shuffle && count > 1) {
    const offset = 1 + Math.floor(random() * (count - 1));
    return (current + offset) % count;
  }
  if (current + 1 < count) return current + 1;
  return repeat === 'all' ? 0 : null;
}
export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
