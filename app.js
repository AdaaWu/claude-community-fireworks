import {ApplauseDetector,features,clamp,dbToMeter,percentile} from './detection.js';
import {FireworkShow} from './show.js';
const $=id=>document.getElementById(id);
const canvas=$('fireworks'), stage=$('stage'), ctx=canvas.getContext('2d');
const palette={
  claude:['#f2ac91','#ffcf96','#ffedc4','#cd795f','#e5a0ae','#bda0dd'],
  festival:['#ffdd8a','#ff8e9a','#89d8d1','#bba4ff','#fbb67f','#fff7dc'],
  gold:['#ffd575','#eaa953','#fff3cb','#ffd99d','#d8ae6a'],
  aurora:['#92e2d2','#96b9fb','#c4a5ff','#ffadc7','#d6f2ed']
};
let width=0,height=0,dpr=1,particles=[],rockets=[],stars=[],launchQueue=[],lastFrame=0;
let energy=0,manualEnergy=0,manualUntil=0,lastSound=0;
const show=new FireworkShow();
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
$('gentle').checked=Boolean(reducedMotion);
const rand=(a,b)=>a+Math.random()*(b-a);
function resize(){
  const rect=canvas.getBoundingClientRect();
  width=rect.width;height=rect.height;dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.max(1,Math.round(width*dpr));canvas.height=Math.max(1,Math.round(height*dpr));
  ctx.setTransform(dpr,0,0,dpr,0,0);
  stars=Array.from({length:Math.round(clamp(width/8,30,160))},()=>({x:Math.random()*width,y:Math.random()*height,r:rand(.4,1.2),a:rand(.08,.38)}));
}
new ResizeObserver(resize).observe(stage);resize();
function pickColor(){const p=palette[$('palette').value]||palette.claude;return p[Math.floor(Math.random()*p.length)]}
function launch(large=false){
  if(width<1||height<1||rockets.length>=18)return;
  const side=Math.random()<.5;
  const tx=rand(width*.1,width*.9);
  const ty=rand(height*.12,height*.61);
  const startX=clamp(tx+rand(-width*.2,width*.2),width*.05,width*.95);
  rockets.push({x:startX,y:height+8,sx:startX,sy:height+8,tx,ty,t:0,duration:rand(.55,1.1),color:pickColor(),large,side});
}
function explode(x,y,color,large){
  const gentle=$('gentle').checked;
  const scale=Number($('intensity').value)/100;
  const count=Math.floor((large?165:105)*scale*(gentle?.55:1));
  const size=clamp(Math.min(width,height)/500,.65,1.65)*(large?1.45:1.1);
  const ring=Math.random()>.65;
  for(let i=0;i<count&&particles.length<2300;i++){
    const angle=i/count*Math.PI*2+rand(-.08,.08),speed=(ring?rand(100,166):rand(42,185))*size;
    particles.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,g:rand(17,42),age:0,life:rand(1.2,2.55),color:i%7===0?'#fff3c9':color,r:rand(.95,2.1),spark:i%8===0});
  }
}
function queueBurst(level){
  const now=performance.now();
  const count=[0,1,4,8][level];
  const gentle=$('gentle').checked;
  const actual=gentle?Math.max(1,Math.ceil(count*.65)):count;
  for(let i=0;i<actual&&launchQueue.length<24;i++)launchQueue.push({at:now+i*(level===3?200:level===2?250:0),large:level===3&&i%2===0});
  manualEnergy=[0,.25,.65,1][level];manualUntil=now+(level===1?1400:level===2?2200:3000);
}
const barEls=[];
for(let i=0;i<31;i++){const bar=document.createElement('i');bar.style.height='4px';$('stageEnergy').append(bar);barEls.push(bar)}
function updateStage(now){
  let shown=Math.max(energy,show.level(now),now<manualUntil?manualEnergy:0);
  if(now>=manualUntil)manualEnergy=0;
  const level=shown>.72?3:shown>.37?2:shown>.04?1:0;
  const isArmed=$('armed').checked&&Boolean(stream);
  $('stageStatus').classList.toggle('active',level>0);
  $('stageStatus').classList.toggle('ready',level===0&&isArmed);
  $('stageStatusText').textContent=level?['','掌聲響起','熱烈掌聲','全場歡呼'][level]:isArmed?'等待掌聲':'等待演出';
  $('stageTier').textContent=level?['','APPLAUSE','BIG APPLAUSE','CELEBRATE TOGETHER'][level]:'READY FOR THE MOMENT';
  for(let i=0;i<barEls.length;i++){
    const h=4+20*shown*(.42+.58*Math.abs(Math.sin(now/220+i*.64)))*(1-.35*Math.abs((i-15)/15));
    barEls[i].style.height=h+'px';
    barEls[i].style.opacity=String(.32+.58*shown);
    barEls[i].style.background=shown>.72?'#ffd1a4':shown>.1?'#d79281':'#a37279';
  }
}
function render(now){
  const dt=lastFrame?Math.min((now-lastFrame)/1000,.035):.016;lastFrame=now;
  ctx.clearRect(0,0,width,height);
  if(width&&height){
    const beat=show.tick(now,{density:Number($('intensity').value)/100,gentle:$('gentle').checked});
    if(beat){launch(beat.large&&Math.random()>.30);if(beat.extra&&Math.random()>.65&&rockets.length<12)launch(false)}
    for(const s of stars){ctx.globalAlpha=s.a;ctx.fillStyle='#eed5c9';ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,Math.PI*2);ctx.fill()}
    ctx.globalAlpha=1;
    for(let i=launchQueue.length-1;i>=0;i--)if(launchQueue[i].at<=now){launch(launchQueue[i].large);launchQueue.splice(i,1)}
    for(let i=rockets.length-1;i>=0;i--){
      const r=rockets[i];const ox=r.x,oy=r.y;r.t+=dt;
      const t=Math.min(1,r.t/r.duration),ease=1-Math.pow(1-t,1.45);
      r.x=r.sx+(r.tx-r.sx)*t;r.y=r.sy+(r.ty-r.sy)*ease;
      ctx.globalAlpha=.7;ctx.strokeStyle=r.color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(ox,oy+8);ctx.lineTo(r.x,r.y);ctx.stroke();
      if(t>=1){explode(r.x,r.y,r.color,r.large);rockets.splice(i,1)}
    }
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];p.age+=dt;
      if(p.age>=p.life){particles.splice(i,1);continue}
      const t=p.age/p.life;
      const a=(1-t)**1.2*($('gentle').checked?.70:1);
      const ox=p.x,oy=p.y;p.vx*=Math.pow(.62,dt);p.vy=p.vy*Math.pow(.62,dt)+p.g*dt;
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      ctx.globalAlpha=a*.98;ctx.strokeStyle=p.color;ctx.lineWidth=p.r*Math.max(.5,1-t*.55);ctx.beginPath();ctx.moveTo(p.x-p.vx*.09,p.y-p.vy*.09);ctx.lineTo(p.x,p.y);ctx.stroke();
      if(p.spark&&!$('gentle').checked){ctx.globalAlpha=a*.55;ctx.fillStyle='#fff9e5';ctx.beginPath();ctx.arc(ox,oy,p.r*.8,0,Math.PI*2);ctx.fill()}
    }
    ctx.globalAlpha=1;
  }
  if(now-lastSound>320)energy*=.94;
  if(!lastStageUpdate||now-lastStageUpdate>85){updateStage(now);lastStageUpdate=now}
  requestAnimationFrame(render)
}
let lastStageUpdate=0;
let stream=null,context=null,source=null,analyser=null,processing=0,connecting=false,calibration=null,lastReading=null;
const detector=new ApplauseDetector();
function message(text,error=false){$('audioMessage').textContent=text;$('audioMessage').classList.toggle('error',error)}
function resetMeter(){
  $('dbText').textContent='— dBFS';$('meterFill').style.width='0%';$('micMeter').setAttribute('aria-valuenow','0');$('thresholdMarker').style.opacity='0';$('classification').textContent='等待啟用';energy=0;
}
function refreshConnection(){
  const active=Boolean(stream);
  $('micBadge').classList.toggle('connected',active);
  $('micBadge').innerHTML=active?'<span class="led"></span> 已連線':'<span class="led"></span> 未連線';
  $('micToggle').innerHTML=active?'<span>■</span> 停止麥克風':'<span>◉</span> 啟用麥克風';
  $('micToggle').disabled=connecting;
  $('calibrate').disabled=!active||Boolean(calibration);
  $('armed').disabled=!active||Boolean(calibration);
  $('inputDevice').disabled=connecting;
  if(!active){$('armed').checked=false;show.cancelApplause()}
}
async function refreshDevices(){
  if(!navigator.mediaDevices?.enumerateDevices)return;
  try{
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');
    const selected=$('inputDevice').value;
    $('inputDevice').replaceChildren(new Option('系統預設麥克風',''));
    for(const [i,d] of devices.entries())if(d.deviceId&&d.deviceId!=='default')$('inputDevice').append(new Option(d.label||('麥克風 '+(i+1)),d.deviceId));
    if([...$('inputDevice').options].some(o=>o.value===selected))$('inputDevice').value=selected;
  }catch{}
}
async function stopMic(silent=false){
  clearInterval(processing);processing=0;calibration=null;
  $('calibrate').textContent='校正環境音';
  if(source)try{source.disconnect()}catch{}
  const oldStream=stream,oldContext=context;
  stream=null;context=null;source=null;analyser=null;
  oldStream?.getTracks().forEach(t=>t.stop());
  if(oldContext&&oldContext.state!=='closed')try{await oldContext.close()}catch{}
  detector.reset();resetMeter();refreshConnection();
  if(!silent)message('麥克風已關閉。仍可手動施放煙火。');
}
async function startMic(){
  if(connecting||stream)return;
  if(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)){message('此環境無法使用麥克風。請用 HTTPS 網址及支援的瀏覽器開啟。',true);return}
  connecting=true;refreshConnection();message('正在等待麥克風授權…');
  try{
    const id=$('inputDevice').value;
    const C=window.AudioContext||window.webkitAudioContext;
    context=new C();
    await context.resume();
    stream=await navigator.mediaDevices.getUserMedia({audio:{...(id?{deviceId:{exact:id}}:{}),echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1},video:false});
    source=context.createMediaStreamSource(stream);
    analyser=context.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.16;
    source.connect(analyser); // Deliberately do not connect to the speakers.
    stream.getAudioTracks().forEach(track=>track.addEventListener('ended',()=>{stopMic(true);message('音訊輸入已中斷。請重新啟用麥克風。',true)}));
    detector.reset();const wave=new Float32Array(analyser.fftSize),spec=new Float32Array(analyser.frequencyBinCount);
    processing=setInterval(()=>processAudio(wave,spec),32);
    message('麥克風已連線。請在安靜時校正約 3 秒，再啟用自動施放。');
    await refreshDevices();
  }catch(e){
    await stopMic(true);
    message(e.name==='NotAllowedError'?'麥克風權限未取得。請檢查瀏覽器網址列的權限設定，再試一次。':e.name==='NotFoundError'?'找不到麥克風，請確認音訊輸入裝置。':'麥克風啟用失敗：'+(e.message||e.name),true)
  }finally{connecting=false;refreshConnection()}
}
function processAudio(wave,spec){
  if(!analyser||!context)return;
  analyser.getFloatTimeDomainData(wave);analyser.getFloatFrequencyData(spec);
  const f=features(wave,spec,context.sampleRate,analyser.fftSize),now=performance.now();
  lastReading=f;
  const reading=detector.update(f,now,Number($('sensitivity').value));
  const meter=dbToMeter(f.db);
  $('dbText').textContent=(f.db<=-99?'≤ −99':f.db.toFixed(1))+' dBFS';
  $('meterFill').style.width=meter+'%';$('micMeter').setAttribute('aria-valuenow',String(Math.round(meter)));
  $('thresholdMarker').style.left=dbToMeter(reading.threshold)+'%';$('thresholdMarker').style.opacity='1';
  if(calibration){
    calibration.values.push(f.db);
    const left=Math.max(0,calibration.end-now);
    $('calibrate').textContent='校正 '+Math.ceil(left/1000)+' 秒';
    $('classification').textContent='環境音校正中';
    energy=0;
    if(left<=0){
      const ambient=percentile(calibration.values,.75);detector.setAmbient(ambient);calibration=null;
      $('calibrate').textContent='校正環境音';refreshConnection();
      message('校正完成：環境音 '+ambient.toFixed(1)+' dBFS。請先測試講話與掌聲，再開啟自動施放。')
    }
    return;
  }
  $('classification').textContent=reading.label;
  energy=reading.level;lastSound=now;
  if($('armed').checked&&reading.qualified)show.triggerApplause(reading.level,now);
}
$('micToggle').addEventListener('click',()=>stream?stopMic():startMic());
$('calibrate').addEventListener('click',()=>{
  if(!stream||calibration)return;
  $('armed').checked=false;show.cancelApplause();calibration={end:performance.now()+3000,values:[]};refreshConnection();
  message('請保持安靜 3 秒，讓系統量測現場背景音。')
});
$('armed').addEventListener('change',()=>{
  if($('armed').checked){message('自動施放已啟用。掌聲持續時煙火會連續綻放，掌聲停止後逐漸收尾。')}
  else {show.cancelApplause();message('自動施放已暫停，麥克風仍可用於測試。')}
});
$('inputDevice').addEventListener('change',async()=>{if(stream){await stopMic(true);await startMic()}});
navigator.mediaDevices?.addEventListener?.('devicechange',refreshDevices);
refreshDevices();
for(const id of ['sensitivity','intensity'])$(id).addEventListener('input',()=>$(id+'Value').value=$(id).value+'%');
$('resetSettings').addEventListener('click',()=>{$('sensitivity').value=60;$('intensity').value=100;$('sensitivityValue').value='60%';$('intensityValue').value='100%';$('palette').value='claude';$('gentle').checked=Boolean(reducedMotion)});
document.querySelectorAll('.manual').forEach(b=>b.addEventListener('click',()=>queueBurst(Number(b.dataset.level))));
$('clear').addEventListener('click',()=>{show.stop();$('armed').checked=false;if(stream)$('armed').dispatchEvent(new Event('change'));particles=[];rockets=[];launchQueue=[];manualEnergy=0;manualUntil=0;energy=0;ctx.clearRect(0,0,width,height)});
for(const [input,output] of [['editTitle','eventTitle'],['editHeadline','headline'],['editSubline','subline']])$(input).addEventListener('input',()=>$(output).textContent=$(input).value);
async function toggleFullscreen(){
  if(document.fullscreenElement){await document.exitFullscreen();return}
  if(stage.classList.contains('fullscreen-fallback')){stage.classList.remove('fullscreen-fallback');document.body.classList.remove('projection-fallback');document.body.style.overflow='';return}
  try{if(stage.requestFullscreen){await stage.requestFullscreen();return}}catch{}
  stage.classList.add('fullscreen-fallback');document.body.classList.add('projection-fallback');document.body.style.overflow='hidden'
}
$('fullscreen').addEventListener('click',toggleFullscreen);$('exitStage').addEventListener('click',toggleFullscreen);
document.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
  const target=e.target;
  if(target?.matches?.('input,textarea,select,summary,[contenteditable="true"]'))return;
  if(e.code==='Space'&&(target?.tagName!=='BUTTON'||document.fullscreenElement||stage.classList.contains('fullscreen-fallback'))){e.preventDefault();queueBurst(2)}
  if(['1','2','3'].includes(e.key)){e.preventDefault();queueBurst(Number(e.key))}
  if(e.key.toLowerCase()==='a'&&!$('armed').disabled){$('armed').checked=!$('armed').checked;$('armed').dispatchEvent(new Event('change'))}
  if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen()}
  if(e.key==='Escape'&&stage.classList.contains('fullscreen-fallback'))toggleFullscreen()
});
window.addEventListener('pagehide',()=>{stream?.getTracks().forEach(t=>t.stop());context?.close().catch(()=>{})});
refreshConnection();
requestAnimationFrame(render);
