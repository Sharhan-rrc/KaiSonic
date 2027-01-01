import { describe, expect, it } from 'vitest';
import { formatTime, nextIndex, nextRepeat } from './player';
describe('player logic', () => {
  it('cycles the repeat modes', () => { expect(nextRepeat('off')).toBe('all'); expect(nextRepeat('all')).toBe('one'); expect(nextRepeat('one')).toBe('off'); });
  it('stops at the end without repeat', () => expect(nextIndex(2,3,'off',false)).toBeNull());
  it('wraps with repeat all', () => expect(nextIndex(2,3,'all',false)).toBe(0));
  it('repeats the current track', () => expect(nextIndex(1,3,'one',false)).toBe(1));
  it('shuffles without selecting the current track', () => expect(nextIndex(1,3,'off',true,()=>0)).toBe(2));
  it('handles empty libraries', () => expect(nextIndex(0,0,'all',false)).toBeNull());
  it('formats safe timestamps', () => { expect(formatTime(65)).toBe('1:05'); expect(formatTime(NaN)).toBe('0:00'); });
});
