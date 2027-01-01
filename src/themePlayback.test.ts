import {describe,expect,it} from 'vitest';
import {progressFraction,sunsetSunY,sceneProgress} from './themePlayback';
describe('theme progress',()=>{
 it('clamps invalid and out of range values',()=>{expect(progressFraction(10,0)).toBe(0);expect(progressFraction(-1,20)).toBe(0);expect(progressFraction(24,20)).toBe(1);expect(progressFraction(NaN,10)).toBe(0);});
 it('sets the sun progressively and fully below the horizon',()=>{expect(sunsetSunY(0,100)).toBe(18);expect(sunsetSunY(50,100)).toBe(59);expect(sunsetSunY(100,100)).toBe(100);});
 it('responds immediately to rewinding',()=>expect(sunsetSunY(20,100)).toBeLessThan(sunsetSunY(60,100)));
});

describe('scene render pacing',()=>{
 it('keeps exact progress on pause and the endpoints',()=>{
  expect(sceneProgress(30.1,90,false,'mini')).toBe(30.1/90);
  expect(sceneProgress(0,90,true,'full')).toBe(0);
  expect(sceneProgress(90,90,true,'mini')).toBe(1);
 });
 it('coalesces tiny playback changes more aggressively on small surfaces',()=>{
  expect(sceneProgress(30,90,true,'mini')).toBe(sceneProgress(30.2,90,true,'mini'));
  expect(sceneProgress(30.2,90,true,'island')).toBe(sceneProgress(30.8,90,true,'island'));
  expect(sceneProgress(30,90,true,'full')).toBeLessThan(sceneProgress(30.5,90,true,'full'));
 });
});