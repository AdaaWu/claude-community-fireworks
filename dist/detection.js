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
// Normalized autocorrelation of downsampled PCM: voiced speech has repeating
// pitch periods, whereas isolated claps are mostly aperiodic. No recording.
export function voicePeriodicity(wave,sampleRate){
  const step=Math.max(1,Math.floor(sampleRate/12000)), rate=sampleRate/step;
  const n=Math.floor(wave.length/step), samples=new Float32Array(n);
  let mean=0;
  for(let i=0;i<n;i++){let v=0;for(let j=0;j<step;j++)v+=wave[i*step+j];samples[i]=v/step;mean+=samples[i]}
  mean/=Math.max(1,n);
  for(let i=0;i<n;i++)samples[i]-=mean;
  const minLag=Math.max(2,Math.floor(rate/450)), maxLag=Math.min(Math.floor(rate/75),Math.floor(n/2));
  let best=0;
  for(let lag=minLag;lag<=maxLag;lag++){
    let cross=0,a=0,b=0;
    for(let i=lag;i<n;i++){const x=samples[i],y=samples[i-lag];cross+=x*y;a+=x*x;b+=y*y}
    if(a*b>1e-12)best=Math.max(best,cross/Math.sqrt(a*b));
  }
  return clamp(best,0,1);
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
  return {db,crest,periodicity:db>-75?voicePeriodicity(wave,sampleRate):0,bands:bands.map(b=>b/bandTotal),highRatio:high/Math.max(total,1e-15),lowRatio:low/Math.max(total,1e-15),flatness};
}
export class ApplauseDetector{
  constructor(){this.reset()}
  reset(){this.ambient=-57;this.prev=-80;this.envelope=-80;this.last=null;this.hits=[];this.recent=[];this.frames=[];this.pulses=[];this.pulse=null;this.strength=0;}
  setAmbient(db){this.reset();this.ambient=clamp(db,-87,-15)}
  threshold(sensitivity){return clamp(this.ambient+19-14*sensitivity/100,-64,-8)}
  update(f,now,sensitivity){
    const dt=this.last===null?32:clamp(now-this.last,10,160);
    this.last=now;
    const threshold=this.threshold(sensitivity);
    const loud=f.db>threshold;
    const broad=f.highRatio>.10-.06*sensitivity/100 && f.lowRatio<.84 && f.flatness>.015;
    const onset=f.db-this.prev>4 || f.db-this.envelope>8;
    const harmonic=(f.periodicity??0)>.68 && f.lowRatio>.35;
    const voiced=f.lowRatio>.88 || harmonic;
    // Distinct transient track. Release a pulse only after its energy falls;
    // require three separated, short, non-voiced pulses (not one random knock).
    // Keyboard/air hiss typically has much more very-high-band energy than claps.
    const clapColor=broad&&!voiced&&f.lowRatio<.76&&f.flatness>.025&&
      ((f.bands[1]+f.bands[2])>.32||f.crest<16)&&!(f.highRatio>.65&&f.crest>17);
    let pulseConfirmed=false, pulseVolume=0;
    this.pulses=this.pulses.filter(p=>now-p.at<=1700);
    if(voiced&&loud){this.pulses=[];this.pulse=null}
    else {
      if(this.pulse && (!loud||f.db<this.pulse.peak-9)){
        const p=this.pulse;this.pulse=null;
        if(now-p.at<=192&&p.color>=p.duration*.60&&p.peak>threshold){
          const prev=this.pulses.at(-1);
          if(!prev||p.at-prev.at>=120){
            if(prev&&p.at-prev.at>750)this.pulses=[];
            this.pulses.push({at:p.at,peak:p.peak});
            pulseConfirmed=this.pulses.length>=3;
            pulseVolume=clamp((p.peak-threshold)/25,0,1);
          }
        }
      }
      if(this.pulse){
        this.pulse.duration+=dt;
        if(clapColor)this.pulse.color+=dt;
        this.pulse.peak=Math.max(this.pulse.peak,f.db);
        if(now-this.pulse.at>192)this.pulse=null;
      }else if(loud&&clapColor&&f.db-this.prev>5){
        this.pulse={at:now,peak:f.db,duration:dt,color:dt};
      }
    }
    if(loud&&broad&&onset&&(!this.hits.length||now-this.hits[this.hits.length-1]>85))this.hits.push(now);
    this.hits=this.hits.filter(t=>now-t<1000);
    // 看最近 1 秒整體：講話以低頻人聲為主，掌聲幾乎都是寬頻聲
    if(loud)this.recent.push({at:now,dt,broad,low:f.lowRatio,voiced});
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
    const score=applauseScore(this.frames);
    const applauseLike=loud&&score>2+(60-sensitivity)/40;
    // Crowd audio requires sustained broadband occupancy, not merely three
    // syllable onsets. The separate transient route covers sparse solo claps.
    const enough=broadTime>=480;
    const groupQualified=loud&&broad&&enough&&!speechLike&&applauseLike&&!voiced;
    const confidence=speechLike?0:clamp(this.hits.length*.15+broadTime/700*.5,0,1);
    const soloQualified=pulseConfirmed&&!speechLike;
    const qualified=groupQualified||soloQualified;
    const volume=soloQualified?pulseVolume:clamp((f.db-threshold)/25,0,1);
    const target=qualified?clamp(.23+volume*.65+confidence*.12,0,1):0;
    this.strength+=(target-this.strength)*(target>this.strength?.65:.14);
    this.prev=f.db;
    this.envelope+=(f.db-this.envelope)*Math.min(1,dt/240);
    return {level:this.strength,confidence,qualified,threshold,mode:soloQualified?'solo':groupQualified?'group':null,pulseCount:this.pulses.length,score,voicedTime,broadTime,label:soloQualified?'單人掌聲':groupQualified?'群體掌聲':speechLike&&loud?'疑似人聲':loud?'偵測聲音':'安靜'};
  }
}
