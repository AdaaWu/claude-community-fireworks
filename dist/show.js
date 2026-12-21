// Scheduling independent of rendering and microphone input.
// Any qualified applause starts a sequence, small or large; silence ends it.
export class FireworkShow {
  constructor(){this.applauseUntil=0;this.applauseLevel=0;this.nextLaunchAt=0}
  triggerApplause(level,now){
    if(now>=this.applauseUntil)this.nextLaunchAt=now;
    this.applauseLevel=Math.min(1,Math.max(.24,level));
    this.applauseUntil=now+2600;
  }
  cancelApplause(){this.applauseUntil=0;this.applauseLevel=0;this.nextLaunchAt=0}
  stop(){this.cancelApplause()}
  level(now){
    const remaining=this.applauseUntil-now;
    return remaining>0?this.applauseLevel*Math.min(1,.40+remaining/2600):0;
  }
  tick(now,{density=1,gentle=false}={}){
    const power=this.level(now);
    if(power<=0||now<this.nextLaunchAt)return null;
    const strength=Math.min(1,Math.max(0,power));
    // Bound the interval even at the lowest density so small applause still
    // produces several overlapping bursts, followed by a natural fade.
    const base=590-420*strength;
    this.nextLaunchAt=now+Math.min(650,Math.max(150,base/Math.max(.35,density)*(gentle?1.6:1)));
    return {large:strength>=.7,extra:strength>.8&&!gentle&&density>=1};
  }
}
