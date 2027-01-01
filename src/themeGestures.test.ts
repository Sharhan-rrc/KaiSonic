import {describe,it,expect} from 'vitest';
import {angularDelta,rotaryTheme} from './themeGestures';
describe('rotational seeking',()=>{
 it('unwraps the angular seam in both directions',()=>{
  expect(angularDelta(Math.PI-.1,-Math.PI+.1)).toBeCloseTo(.2);
  expect(angularDelta(-Math.PI+.1,Math.PI-.1)).toBeCloseTo(-.2);
 });
 it('uses clockwise screen coordinates for forward rotation',()=>{
  expect(angularDelta(-Math.PI/2,0)).toBeCloseTo(Math.PI/2);
  expect(angularDelta(0,-Math.PI/2)).toBeCloseTo(-Math.PI/2);
 });
 it('reserves rotational gestures for circular worlds',()=>{
  for(const id of ['vinyl','aurora','cosmos'] as const)expect(rotaryTheme(id)).toBe(true);
  expect(rotaryTheme('forest')).toBe(false);
 });
});
