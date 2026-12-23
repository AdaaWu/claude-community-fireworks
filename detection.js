// Heuristic applause detector for local event operation. It is intentionally conservative
// and is not a machine-learning sound classifier. Calibrate and test at the venue.
export const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
export const dbToMeter = db => clamp((db+75)/70,0,1)*100;
export function percentile(values,q=.75) {
  if(!values.length) return -57;
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.floor((sorted.length-1)*q)];
}
export function features(wave, spectrum, sampleRate, fftSize) {
  let sum=0;
  for(const x of wave) sum+=x*x;
  const db=20*Math.log10(Math.max(0.00001,Math.sqrt(sum/wave.length)));
  const step=sampleRate/fftSize;
  let low=0,high=0,total=0,arith=0,logSum=0,bins=0;
  for(let i=0;i<spectrum.length;i++){
    const hz=i*step;
    if(hz<150||hz>8500)continue;
    const energy=Math.pow(10,Math.max(-125,spectrum[i])/10);
    total+=energy;
    if(hz<1200)low+=energy;
    if(hz>=1800)high+=energy;
    if(hz>=700){arith+=energy;logSum+=Math.log(Math.max(energy,1e-15));bins++}
  }
  const flatness=bins ? Math.exp(logSum/bins)/Math.max(arith/bins,1e-15):0;
  return {db,highRatio:high/Math.max(total,1e-15),lowRatio:low/Math.max(total,1e-15),flatness};
}
export class ApplauseDetector{
  constructor(){this.reset()}
  reset(){this.ambient=-57;this.prev=-80;this.envelope=-80;this.last=null;this.hits=[];this.recent=[];this.strength=0;}
  setAmbient(db){this.ambient=clamp(db,-87,-15);this.hits=[];this.recent=[];this.strength=0}
  threshold(sensitivity){return clamp(this.ambient+19-14*sensitivity/100,-64,-8)}
  update(f,now,sensitivity){
    const dt=this.last===null?32:clamp(now-this.last,10,160);
    this.last=now;
    const threshold=this.threshold(sensitivity);
    const loud=f.db>threshold;
    const broad=f.highRatio>.10-.06*sensitivity/100 && f.lowRatio<.84 && f.flatness>.015;
    const onset=f.db-this.prev>4 || f.db-this.envelope>8;
    if(loud&&broad&&onset&&(!this.hits.length||now-this.hits[this.hits.length-1]>85))this.hits.push(now);
    this.hits=this.hits.filter(t=>now-t<1000);
    // 看最近 1 秒整體：講話以低頻人聲為主，掌聲幾乎都是寬頻聲
    if(loud)this.recent.push({at:now,dt,broad,low:f.lowRatio,voiced:f.lowRatio>.9});
    this.recent=this.recent.filter(r=>now-r.at<1000);
    const time=key=>this.recent.reduce((sum,r)=>sum+(r[key]?r.dt:0),0);
    const broadTime=time('broad'),voicedTime=time('voiced');
    // 講話在低頻母音與高頻氣音間來回跳，掌聲的音色穩定
    const count=this.recent.length||1;
    const mean=this.recent.reduce((sum,r)=>sum+r.low,0)/count;
    const spread=Math.sqrt(this.recent.reduce((sum,r)=>sum+(r.low-mean)**2,0)/count);
    const speechLike=voicedTime>.1*(voicedTime+broadTime)||spread>.21;
    const enough=this.hits.length>=3||broadTime>=600;
    const confidence=speechLike?0:clamp(this.hits.length*.15+broadTime/700*.5,0,1);
    const qualified=loud&&broad&&enough&&!speechLike;
    const volume=clamp((f.db-threshold)/25,0,1);
    const target=qualified?clamp(.23+volume*.65+confidence*.12,0,1):0;
    this.strength+=(target-this.strength)*(target>this.strength?.65:.14);
    this.prev=f.db;
    this.envelope+=(f.db-this.envelope)*Math.min(1,dt/240);
    return {level:this.strength,confidence,qualified,threshold,label:qualified?'疑似掌聲':loud?'偵測聲音':'安靜'};
  }
}
