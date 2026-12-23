import test from 'node:test';
import assert from 'node:assert/strict';
import {ApplauseDetector} from '../dist/detection.js';

// 每格 32 毫秒的聲音特徵，數值取自實際語音與掌聲的量測範圍
const quiet={db:-60,highRatio:.2,lowRatio:.5,flatness:.03,crest:11,bands:[.3,.2,.2,.15,.1,.05]};
const vowel={db:-22,highRatio:.02,lowRatio:.95,flatness:.07,crest:10,bands:[.8,.15,.03,.01,.01,0]};
const hiss={db:-26,highRatio:.75,lowRatio:.22,flatness:.22,crest:11,bands:[.12,.1,.08,.2,.35,.15]};
const clap={db:-20,highRatio:.2,lowRatio:.3,flatness:.09,crest:11,bands:[.12,.18,.55,.1,.04,.01]};
const key={db:-30,highRatio:.72,lowRatio:.2,flatness:.27,crest:19,bands:[.08,.12,.31,.38,.08,.03]};
const repeat=(frame,n)=>Array(n).fill(frame);
function qualifiedFrames(frames,sensitivity=60){
  const d=new ApplauseDetector();d.setAmbient(-58);
  return frames.map((f,i)=>d.update(f,i*32,sensitivity).qualified);
}
const speech=Array.from({length:12},()=>[...repeat(hiss,4),...repeat(vowel,8),...repeat(quiet,2)]).flat();
const applause=Array.from({length:8},()=>[...repeat(clap,6),...repeat(quiet,2)]).flat();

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
for(const sensitivity of [0,60,100])test(`連續打字不算掌聲，靈敏度 ${sensitivity}`,()=>{
  const typing=Array.from({length:20},()=>[...repeat(key,2),...repeat(quiet,3)]).flat();
  assert.equal(qualifiedFrames(typing,sensitivity).some(Boolean),false);
});
test('單獨一下撞擊聲不算掌聲',()=>{
  assert.equal(qualifiedFrames([...repeat(quiet,20),...repeat(clap,3),...repeat(quiet,20)]).some(Boolean),false);
});
test('幾個人一起拍手，1.5 秒內判定為掌聲',()=>{
  const at=qualifiedFrames(applause).indexOf(true);
  assert.ok(at>=0&&at*32<=1500,`第 ${at*32} 毫秒`);
});
test('全場持續鼓掌，1 秒內判定為掌聲',()=>{
  const at=qualifiedFrames(repeat(clap,60)).indexOf(true);
  assert.ok(at>=0&&at*32<=1000,`第 ${at*32} 毫秒`);
});
test('講話結束後觀眾鼓掌，1.5 秒內判定為掌聲',()=>{
  const at=qualifiedFrames([...speech,...repeat(clap,60)]).indexOf(true);
  assert.ok(at>=speech.length&&(at-speech.length)*32<=1500,`講話結束後 ${(at-speech.length)*32} 毫秒`);
});
test('講者還在講話時觀眾開始鼓掌，2 秒內判定為掌聲',()=>{
  const clapOverVowel={db:-19,highRatio:.2,lowRatio:.55,flatness:.07,crest:11,bands:[.3,.25,.36,.06,.02,.01]};
  const mixed=Array.from({length:8},()=>[...repeat(clap,4),...repeat(clapOverVowel,4),...repeat(clap,2),...repeat(clapOverVowel,4)]).flat();
  const at=qualifiedFrames([...speech,...mixed]).indexOf(true);
  assert.ok(at>=speech.length&&(at-speech.length)*32<=2000,`開始鼓掌後 ${(at-speech.length)*32} 毫秒`);
});
