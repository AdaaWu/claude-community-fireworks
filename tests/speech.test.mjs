import test from 'node:test';
import assert from 'node:assert/strict';
import {ApplauseDetector} from '../dist/detection.js';

// 每格 32 毫秒的聲音特徵，數值取自實際語音與掌聲的量測範圍
const quiet={db:-60,highRatio:.2,lowRatio:.5,flatness:.03};
const vowel={db:-22,highRatio:.02,lowRatio:.95,flatness:.07};
const hiss={db:-26,highRatio:.75,lowRatio:.22,flatness:.22};
const clap={db:-20,highRatio:.2,lowRatio:.45,flatness:.08};
const repeat=(frame,n)=>Array(n).fill(frame);
function qualifiedFrames(frames,sensitivity=60){
  const d=new ApplauseDetector();d.setAmbient(-58);
  return frames.map((f,i)=>d.update(f,i*32,sensitivity).qualified);
}
const speech=Array.from({length:12},()=>[...repeat(hiss,4),...repeat(vowel,8),...repeat(quiet,2)]).flat();
const applause=Array.from({length:8},()=>[...repeat(clap,3),...repeat(quiet,5)]).flat();

for(const sensitivity of [0,60,100])test(`講話夾帶氣音不算掌聲，靈敏度 ${sensitivity}`,()=>{
  assert.equal(qualifiedFrames(speech,sensitivity).filter(Boolean).length,0);
});
test('氣音密集的講話不算掌聲',()=>{
  const dense=Array.from({length:12},()=>[...repeat(hiss,7),...repeat(vowel,2)]).flat();
  assert.equal(qualifiedFrames(dense).slice(9).some(Boolean),false);
});
test('低音較薄的人聲不算掌聲',()=>{
  const thinVowel={...vowel,highRatio:.1,lowRatio:.82};
  const thin=Array.from({length:12},()=>[...repeat(thinVowel,5),...repeat(hiss,4)]).flat();
  assert.equal(qualifiedFrames(thin).slice(12).some(Boolean),false);
});
test('句首單獨一個氣音不算掌聲',()=>{
  assert.equal(qualifiedFrames([...repeat(quiet,20),...repeat(hiss,6),...repeat(quiet,20)]).some(Boolean),false);
});
test('單獨一下撞擊聲不算掌聲',()=>{
  assert.equal(qualifiedFrames([...repeat(quiet,20),...repeat(clap,3),...repeat(quiet,20)]).some(Boolean),false);
});
test('一個人連續拍手，1 秒內判定為掌聲',()=>{
  const at=qualifiedFrames(applause).indexOf(true);
  assert.ok(at>=0&&at*32<=1000,`第 ${at*32} 毫秒`);
});
test('全場持續鼓掌，1 秒內判定為掌聲',()=>{
  const at=qualifiedFrames(repeat(clap,60)).indexOf(true);
  assert.ok(at>=0&&at*32<=1000,`第 ${at*32} 毫秒`);
});
test('講話結束後觀眾鼓掌，1.5 秒內判定為掌聲',()=>{
  const at=qualifiedFrames([...speech,...repeat(clap,60)]).indexOf(true);
  assert.ok(at>=speech.length&&(at-speech.length)*32<=1500,`講話結束後 ${(at-speech.length)*32} 毫秒`);
});
