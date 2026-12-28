import test from 'node:test';
import assert from 'node:assert/strict';
import {ApplauseDetector,voicePeriodicity} from '../dist/detection.js';

const quiet={db:-65,highRatio:.2,lowRatio:.5,flatness:.03,crest:11,bands:[.3,.2,.2,.15,.1,.05],periodicity:0};
const clap={db:-30,highRatio:.2,lowRatio:.3,flatness:.09,crest:11,bands:[.12,.18,.55,.1,.04,.01],periodicity:.08};
const vowel={db:-25,highRatio:.2,lowRatio:.48,flatness:.08,crest:10,bands:[.23,.25,.28,.14,.08,.02],periodicity:.9};
const hiss={db:-25,highRatio:.78,lowRatio:.15,flatness:.25,crest:12,bands:[.05,.10,.12,.25,.35,.13],periodicity:.1};
const key={db:-30,highRatio:.72,lowRatio:.2,flatness:.27,crest:19,bands:[.08,.12,.31,.38,.08,.03],periodicity:.05};
const repeat=(f,n)=>Array(n).fill(f);
const pulses=(f,n,gap=6)=>Array.from({length:n},()=>[...repeat(f,2),...repeat(quiet,gap)]).flat();
const run=(frames,sensitivity=60,ambient=-58)=>{
  const detector=new ApplauseDetector();detector.setAmbient(ambient);
  return [...repeat(quiet,20),...frames].map((f,i)=>detector.update(f,i*32,sensitivity)).slice(20);
};
for(const sensitivity of [10,60,100]){
  test(`單人短促連拍可觸發，靈敏度 ${sensitivity}`,()=>{
    const results=run(pulses(clap,8),sensitivity);
    const first=results.findIndex(r=>r.mode==='solo');
    assert.ok(first>=0&&first*32<1000,`first=${first*32}ms`);
    assert.ok(results.filter(r=>r.mode==='solo').length>=3);
  });
  test(`規律鍵盤短擊仍不觸發，靈敏度 ${sensitivity}`,()=>assert.ok(run(pulses(key,16),sensitivity).every(r=>!r.qualified)));
}
test('單人較慢連拍可觸發',()=>{
  const results=run(pulses(clap,8,13));
  assert.ok(results.some(r=>r.mode==='solo'));
});
test('較輕掌聲可觸發',()=>assert.ok(run(pulses({...clap,db:-42},8),100).some(r=>r.mode==='solo')));
test('偶發單拍／兩個撞擊不觸發',()=>assert.ok(run(pulses(clap,2)).every(r=>!r.qualified)));
test('高頻氣音混合較薄但有週期的母音，不觸發',()=>{
  // Synthetic speaking sequence, not a recording of the reported phrase.
  const speech=Array.from({length:20},()=>[...repeat(hiss,2),...repeat(vowel,5),...repeat(quiet,2)]).flat();
  assert.ok(run(speech).every(r=>!r.qualified));
});
test('分隔的四個音節（脈衝起音後接母音），不當成拍手',()=>{
  const speech=Array.from({length:4},()=>[...repeat(clap,2),...repeat(vowel,6),...repeat(quiet,4)]).flat();
  assert.ok(run(speech).every(r=>!r.qualified));
});
test('安靜段落超過窗口後，不保留上一段掌聲',()=>{
  const r=run([...pulses(clap,5),...repeat(quiet,100),...pulses(clap,1)]);
  assert.ok(r.some(r=>r.mode==='solo'));
  assert.ok(r.slice(-10).every(r=>!r.qualified));
});
test('音訊特徵：週期性人聲代理與非週期噪音可分辨',()=>{
  let seed=42;
  for(const sampleRate of [44100,48000]){
    const periodic=Float32Array.from({length:2048},(_,i)=>.4*Math.sin(2*Math.PI*180*i/sampleRate)+.15*Math.sin(2*Math.PI*360*i/sampleRate));
    const noise=Float32Array.from({length:2048},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/2**32-.5)*.5});
    assert.ok(voicePeriodicity(periodic,sampleRate)>.8);
    assert.ok(voicePeriodicity(noise,sampleRate)<.5);
  }
});
