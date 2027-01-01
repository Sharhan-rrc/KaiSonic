import {describe,it,expect} from 'vitest';
import {themes,validAccent,contrast,accentInk,parseThemeSelection} from './themes';
describe('theme system',()=>{
 for(const t of themes)for(const mode of ['dark','light'] as const)it(t.name+' '+mode+' has legible colors',()=>{const p=t[mode];expect(validAccent(t.id,mode,p.accent)).toBe(true);expect(contrast(p.accent,accentInk(p.accent))).toBeGreaterThanOrEqual(4.5);for(const bg of [p.bg,p.panel,p.side]){expect(contrast(p.text,bg)).toBeGreaterThanOrEqual(4.5);expect(contrast(p.muted,bg)).toBeGreaterThanOrEqual(4.5);}});
 it('rejects an inaccessible color',()=>expect(validAccent('signature','dark','#222222')).toBe(false));
});

describe('remembered theme selection',()=>{
 it('restores a valid built-in theme',()=>expect(parseThemeSelection('{"theme":"forest","customId":null}',[])).toEqual({theme:'forest',customId:null}));
 it('restores custom theme from its current base',()=>expect(parseThemeSelection('{"theme":"signature","customId":"custom-1"}',[{id:'custom-1',name:'Nighttime',base:'night',darkAccent:'#c6dcff',lightAccent:'#334c83'}])).toEqual({theme:'night',customId:'custom-1'}));
 it('falls back safely for deleted custom or malformed values',()=>{
  expect(parseThemeSelection('{"theme":"forest","customId":"missing"}',[])).toEqual({theme:'forest',customId:null});
  expect(parseThemeSelection('invalid',[])).toEqual({theme:'signature',customId:null});
 });
});