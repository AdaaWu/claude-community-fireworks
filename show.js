// Scheduling independent of rendering and microphone input.
// Any qualified applause starts full-screen waves, small or large; silence ends them.
const COLUMNS=6,ROWS=[[.08,.24],[.25,.42],[.43,.62]];
const between=(a,b)=>a+Math.random()*(b-a);
function shuffle(list){
  for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}
  return list;
}
// 一波煙火的位置與大小，x、y 為 0 到 1 的畫面比例
export function planWave(gentle=false){
  const cells=[];
  for(let c=0;c<COLUMNS;c++)for(let r=0;r<ROWS.length;r++){
    if(gentle&&(c+r)%2)continue;
    cells.push({x:(c+between(.1,.9))/COLUMNS,y:between(...ROWS[r])});
  }
  const sizes=shuffle(cells.map((_,i)=>['large','medium','small'][i%3]));
  return shuffle(cells).map((cell,i)=>({...cell,size:sizes[i]}));
}
export class FireworkShow {
  constructor(){this.cancelApplause()}
  triggerApplause(level,now){
    if(now>=this.applauseUntil){this.nextWaveAt=now;this.pending=[]}
    this.applauseLevel=Math.min(1,Math.max(.24,level));
    this.applauseUntil=now+2600;
  }
  cancelApplause(){this.applauseUntil=0;this.applauseLevel=0;this.nextWaveAt=0;this.pending=[]}
  stop(){this.cancelApplause()}
  level(now){
    const remaining=this.applauseUntil-now;
    return remaining>0?this.applauseLevel*Math.min(1,.40+remaining/2600):0;
  }
  // 回傳這一格畫面要發射的煙火，沒有則回傳 null
  tick(now,{gentle=false}={}){
    if(this.level(now)<=0){this.pending=[];return null}
    if(now>=this.nextWaveAt){
      const interval=1250-400*Math.max(0,(this.applauseLevel-.3)/.7);
      const wave=planWave(gentle),slot=interval*.88/wave.length;
      wave.forEach((shot,i)=>this.pending.push({...shot,at:now+slot*(i+(i?between(0,.6):0))}));
      this.nextWaveAt=now+interval;
    }
    const due=this.pending.filter(shot=>shot.at<=now);
    if(!due.length)return null;
    this.pending=this.pending.filter(shot=>shot.at>now);
    return due;
  }
}
