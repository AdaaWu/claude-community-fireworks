import assert from 'node:assert/strict';
import {FireworkShow} from '../dist/show.js';
function countBursts(level,options={}) {
  const show=new FireworkShow();
  show.triggerApplause(level,1000);
  let count=0;
  for(let t=1000;t<3600;t+=16)if(show.tick(t,options))count++;
  assert.equal(show.tick(3601,options),null,'silence ends show automatically');
  return count;
}
const small=countBursts(.01,{density:.35,gentle:true});
const normal=countBursts(.24);
const large=countBursts(.95);
assert.ok(small>=4,'even a weak qualified clap produces multiple fireworks at minimum density');
assert.ok(normal>=4);
assert.ok(large>normal,'loud applause produces more frequent fireworks');
const show=new FireworkShow();
assert.equal(show.tick(1000),null);
show.triggerApplause(.4,2000);assert.ok(show.tick(2000));
show.triggerApplause(.7,4400);assert.ok(show.level(6500)>0);
assert.equal(show.tick(7001),null);
show.triggerApplause(.7,8000);show.cancelApplause();assert.equal(show.tick(8000),null);
console.log('PASS: weak applause',small,'bursts; regular applause',normal,'bursts; loud applause',large,'bursts; sustained applause, automatic expiry, stop');
