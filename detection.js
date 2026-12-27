// Heuristic applause detector for local event operation. It is intentionally conservative
// and is not a machine-learning sound classifier. Calibrate and test at the venue.
export const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
export const dbToMeter = db => clamp((db+75)/70,0,1)*100;
export function percentile(values,q=.75) {
  if(!values.length) return -57;
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.floor((sorted.length-1)*q)];
}
// 以真實錄音訓練的掌聲權重，順序與 applauseScore 的 values 相同
const WEIGHTS=[-0.015,4.153,6.085,-0.324,1.391,-2.361,1.478,3.358,2.857,2.276,-2.47,0.254,-1.091],BIAS=-2.921;
const BAND_EDGES=[600,1200,2500,5000,8500,12000],WINDOW_MS=1504;
// 分數越高越像掌聲，frames 為最近 1.5 秒的聲音
function applauseScore(frames){
  const loud=frames.filter(r=>r.loud);
  if(loud.length<5)return -Infinity;
  const mean=pick=>loud.reduce((sum,r)=>sum+pick(r),0)/loud.length;
  const deviation=key=>{const m=mean(r=>r[key]);return Math.sqrt(mean(r=>(r[key]-m)**2))};
  const share=list=>Math.min(1,list.reduce((sum,r)=>sum+r.dt,0)/WINDOW_MS);
  const peak=Math.max(...loud.map(r=>r.db));
  const values=[
    ...BAND_EDGES.map((_,i)=>Math.log10(mean(r=>r.bands[i])+.001)),
    share(loud),share(loud.filter(r=>r.db>peak-12)),
    mean(r=>r.crest)/10,mean(r=>r.flatness)*3,deviation('low')*3,deviation('db')/10,
    frames.filter(r=>r.onset).length/10
  ];
  return values.reduce((sum,v,i)=>sum+v*WEIGHTS[i],BIAS);
}
export function features(wave, spectrum, sampleRate, fftSize) {
  let sum=0,peak=0;
  for(const x of wave){sum+=x*x;peak=Math.max(peak,Math.abs(x))}
  const db=20*Math.log10(Math.max(0.00001,Math.sqrt(sum/wave.length)));
  const step=sampleRate/fftSize;
  const bands=BAND_EDGES.map(()=>0);
  let low=0,high=0,total=0,arith=0,logSum=0,bins=0;
  for(let i=0;i<spectrum.length;i++){
    const hz=i*step;
    if(hz<150||hz>12000)continue;
    const energy=Math.pow(10,Math.max(-125,spectrum[i])/10);
    bands[BAND_EDGES.findIndex(edge=>hz<=edge)]+=energy;
    if(hz>8500)continue;
    total+=energy;
    if(hz<1200)low+=energy;
    if(hz>=1800)high+=energy;
    if(hz>=700){arith+=energy;logSum+=Math.log(Math.max(energy,1e-15));bins++}
  }
  const flatness=bins ? Math.exp(logSum/bins)/Math.max(arith/bins,1e-15):0;
  const bandTotal=Math.max(bands.reduce((a,b)=>a+b,0),1e-15);
  const crest=20*Math.log10(Math.max(peak,1e-5)/Math.max(Math.sqrt(sum/wave.length),1e-5));
  return {db,crest,bands:bands.map(b=>b/bandTotal),highRatio:high/Math.max(total,1e-15),lowRatio:low/Math.max(total,1e-15),flatness};
}
export class ApplauseDetector{
  constructor(){this.reset()}
  reset(){this.ambient=-57;this.prev=-80;this.envelope=-80;this.last=null;this.hits=[];this.recent=[];this.frames=[];this.strength=0;}
  setAmbient(db){this.ambient=clamp(db,-87,-15);this.hits=[];this.recent=[];this.frames=[];this.strength=0}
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
    this.frames.push({at:now,dt,loud,db:f.db,low:f.lowRatio,bands:f.bands,crest:f.crest,flatness:f.flatness,onset:loud&&f.db-this.prev>4});
    this.frames=this.frames.filter(r=>now-r.at<WINDOW_MS);
    // 靈敏度越高，判定為掌聲所需的分數越低
    const applauseLike=loud&&applauseScore(this.frames)>Math.max(.8,3.5-.035*sensitivity);
    const enough=this.hits.length>=3||broadTime>=600;
    const confidence=speechLike?0:clamp(this.hits.length*.15+broadTime/700*.5,0,1);
    const qualified=loud&&broad&&enough&&!speechLike&&applauseLike;
    const volume=clamp((f.db-threshold)/25,0,1);
    const target=qualified?clamp(.23+volume*.65+confidence*.12,0,1):0;
    this.strength+=(target-this.strength)*(target>this.strength?.65:.14);
    this.prev=f.db;
    this.envelope+=(f.db-this.envelope)*Math.min(1,dt/240);
    return {level:this.strength,confidence,qualified,threshold,label:qualified?'疑似掌聲':loud?'偵測聲音':'安靜'};
  }
}
