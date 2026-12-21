import assert from 'node:assert/strict';
import {ApplauseDetector, features, percentile, dbToMeter} from '../dist/detection.js';
const d=new ApplauseDetector();
d.setAmbient(-58);
let t=0;
for(let i=0;i<30;i++){const r=d.update({db:-60,highRatio:.3,lowRatio:.3,flatness:.20},t+=32,60);assert.equal(r.qualified,false)}
for(let i=0;i<60;i++){const r=d.update({db:-24,highRatio:.04,lowRatio:.9,flatness:.003},t+=32,60);assert.equal(r.qualified,false)}
let found=false;
for(let i=0;i<40;i++){
const r=d.update({db:i%4===0?-18:-32,highRatio:.55,lowRatio:.15,flatness:.15},t+=32,60);
found ||= r.qualified;
}
assert.ok(found,'sustained synthetic broadband pulses should qualify');
for(let i=0;i<60;i++)d.update({db:-60,highRatio:.2,lowRatio:.5,flatness:.03},t+=32,60);
assert.ok(d.strength<.01,'applause energy should decay when quiet');
assert.ok(d.threshold(20)>d.threshold(80),'higher sensitivity lowers threshold');
assert.equal(percentile([-60,-50,-48,-42],.75),-48);
const wave=new Float32Array(2048).fill(0.1), spec=new Float32Array(1024).fill(-35);
const f=features(wave,spec,48000,2048);
assert.ok(Math.abs(f.db+20)<.01);
assert.ok(f.highRatio>.5);
assert.equal(dbToMeter(-75),0);
console.log('PASS: silent input, synthetic speech-like input, broadband pulse gating, decay, threshold and signal features');
