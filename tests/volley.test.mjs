import test from 'node:test';
import assert from 'node:assert/strict';
import {FireworkShow} from '../dist/show.js';

// 模擬每 16 毫秒一格畫面，收集每一束煙火的發射時間與位置（x、y 為 0 到 1 的畫面比例）
function play(show,from,to,{level,every=100,...options}={}){
  const shots=[];
  for(let t=from,next=from;t<to;t+=16){
    if(level!==undefined&&t>=next){show.triggerApplause(level,t);next+=every}
    for(const shot of [].concat(show.tick(t,options)??[]))shots.push({...shot,at:t});
  }
  return shots;
}
function firstWave(level,options){
  const show=new FireworkShow();
  show.triggerApplause(level,1000);
  return play(show,1000,2200,options);
}

test('微弱掌聲在 1.2 秒內發完一波 18 束',()=>{
  assert.equal(firstWave(.01).length,18);
});
test('同一波的 18 束發射時間各不相同',()=>{
  assert.equal(new Set(firstWave(.24).map(s=>s.at)).size,18);
});
test('每一波都鋪滿畫面：左到右 6 區各至少 2 束，上下兩半各至少 6 束',()=>{
  for(let round=0;round<50;round++){
    const wave=firstWave(.24);
    const columns=Array(6).fill(0),rows=[0,0];
    for(const s of wave){columns[Math.min(5,Math.floor(s.x*6))]++;rows[s.y<.35?0:1]++}
    assert.ok(columns.every(n=>n>=2),`各區束數 ${columns}`);
    assert.ok(rows.every(n=>n>=6),`上下束數 ${rows}`);
  }
});
test('掌聲持續 6 秒，任一個 1.5 秒區間都至少 18 束',()=>{
  const shots=play(new FireworkShow(),0,6000,{level:.24});
  for(let start=0;start<=4500;start+=250){
    const n=shots.filter(s=>s.at>=start&&s.at<start+1500).length;
    assert.ok(n>=18,`${start} 毫秒起只有 ${n} 束`);
  }
});
test('熱烈掌聲的總束數多於輕聲掌聲',()=>{
  const soft=play(new FireworkShow(),0,6000,{level:.24}).length;
  const loud=play(new FireworkShow(),0,6000,{level:.95}).length;
  assert.ok(loud>soft,`熱烈 ${loud}，輕聲 ${soft}`);
});
test('掌聲停止 2599 毫秒時仍可發射，2600 毫秒起停止',()=>{
  const before=new FireworkShow();before.triggerApplause(.5,0);
  assert.ok(before.tick(2599));
  const after=new FireworkShow();after.triggerApplause(.5,0);
  assert.equal(after.tick(2600),null);
});
test('柔和動畫每波減為 9 束',()=>{
  assert.equal(firstWave(.24,{gentle:true}).length,9);
});
test('一波發到一半按停止，剩下的全部取消',()=>{
  const show=new FireworkShow();
  show.triggerApplause(.5,0);
  const fired=play(show,0,300).length;
  assert.ok(fired>1&&fired<18,`停止前已發射 ${fired} 束`);
  show.stop();
  assert.equal(play(show,300,3000).length,0);
});
