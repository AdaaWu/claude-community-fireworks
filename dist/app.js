import {ApplauseDetector,features,clamp,dbToMeter,percentile} from './detection.js';
import {FireworkShow,planWave} from './show.js';
import {FireworkRenderer} from './fireworks.js';
const $=id=>document.getElementById(id);
const canvas=$('fireworks'), stage=$('stage'), fireworks=new FireworkRenderer(canvas);
let launchQueue=[],lastFrame=0,finaleAt=0;
let energy=0,manualEnergy=0,manualUntil=0,lastSound=0;
const show=new FireworkShow();
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
$('gentle').checked=Boolean(reducedMotion);
function resize(){
  const rect=canvas.getBoundingClientRect();
  fireworks.resize(rect.width,rect.height,Math.min(devicePixelRatio||1,2));
}
new ResizeObserver(resize).observe(stage);resize();
function effectOptions(){
  return {palette:$('palette').value,density:Number($('intensity').value)/100,gentle:$('gentle').checked};
}
function launch(shot){
  fireworks.launch(shot,effectOptions());
}
function queueBurst(level){
  const now=performance.now();
  const count=[0,1,4,8][level];
  const gentle=$('gentle').checked;
  const actual=gentle?Math.max(1,Math.ceil(count*.65)):count;
  planWave().slice(0,actual).forEach((shot,i)=>{
    if(launchQueue.length<24)launchQueue.push({...shot,size:level===3&&i%2===0?'large':shot.size,at:now+i*(level===3?200:250)});
  });
  if(level===3)finaleAt=now+3000;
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
  const gentle=$('gentle').checked;
  for(const shot of show.tick(now,{gentle})??[])launch(shot);
  for(let i=launchQueue.length-1;i>=0;i--)if(launchQueue[i].at<=now){launch(launchQueue[i]);launchQueue.splice(i,1)}
  if(finaleAt&&now>=finaleAt){finaleAt=0;fireworks.showMascot(effectOptions())}
  fireworks.render(dt,{gentle});
  stage.classList.toggle('finale',fireworks.mascotVisible);
  if(now-lastSound>320)energy*=.94;
  if(!lastStageUpdate||now-lastStageUpdate>85){updateStage(now);lastStageUpdate=now}
  requestAnimationFrame(render)
}
let lastStageUpdate=0;
let stream=null,context=null,source=null,analyser=null,processing=0,connecting=false,calibration=null,lastReading=null;
const detector=new ApplauseDetector();
function message(text,error=false){$('audioMessage').textContent=text;$('audioMessage').classList.toggle('error',error)}
function resetMeter(){
  $('dbText').textContent='— dBFS';$('meterFill').style.width='0%';$('micMeter').setAttribute('aria-valuenow','0');$('thresholdMarker').style.opacity='0';$('classification').textContent='等待啟用';$('audioDebug').textContent='尚未接收音訊';energy=0;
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
    resumeAudio();
    stream=await navigator.mediaDevices.getUserMedia({audio:{...(id?{deviceId:{exact:id}}:{}),echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1},video:false});
    resumeAudio();
    source=context.createMediaStreamSource(stream);
    analyser=context.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.16;
    source.connect(analyser); // Deliberately do not connect to the speakers.
    stream.getAudioTracks().forEach(track=>track.addEventListener('ended',()=>{stopMic(true);message('音訊輸入已中斷。請重新啟用麥克風。',true)}));
    detector.reset();const wave=new Float32Array(analyser.fftSize),spec=new Float32Array(analyser.frequencyBinCount);
    processing=setInterval(()=>processAudio(wave,spec),32);
    await refreshDevices();
    startCalibration(true);
  }catch(e){
    await stopMic(true);
    message(e.name==='NotAllowedError'?'麥克風權限未取得。請檢查瀏覽器網址列的權限設定，再試一次。':e.name==='NotFoundError'?'找不到麥克風，請確認音訊輸入裝置。':'麥克風啟用失敗：'+(e.message||e.name),true)
  }finally{connecting=false;refreshConnection()}
}
function processAudio(wave,spec){
  if(!analyser||!context)return;
  // 音訊尚未啟動時讀到的都是靜音，等啟動後才開始校正
  if(context.state!=='running'){
    if(calibration)calibration.end=performance.now()+3000;
    message('請點一下畫面或按任意鍵，啟動聲音偵測。');return
  }
  if(calibration&&!calibration.values.length)message('請保持安靜 3 秒，讓系統量測現場背景音。');
  analyser.getFloatTimeDomainData(wave);analyser.getFloatFrequencyData(spec);
  const f=features(wave,spec,context.sampleRate,analyser.fftSize),now=performance.now();
  lastReading=f;
  const reading=detector.update(f,now,Number($('sensitivity').value));
  const meter=dbToMeter(f.db);
  if(!$('audioDebug').lastUpdate||now-$('audioDebug').lastUpdate>160){
    const settings=stream?.getAudioTracks()[0]?.getSettings?.()??{};
    $('audioDebug').textContent=`門檻 ${reading.threshold.toFixed(1)} dBFS · 連拍 ${reading.pulseCount} · 週期性 ${f.periodicity.toFixed(2)} · 群體分數 ${Number.isFinite(reading.score)?reading.score.toFixed(2):'—'} · 人聲 ${Math.round(reading.voicedTime)}ms · 降噪 ${settings.noiseSuppression===false?'關':settings.noiseSuppression===true?'開':'未知'}`;
    $('audioDebug').lastUpdate=now;
  }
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
      const ambient=percentile(calibration.values,.75),arm=calibration.arm;detector.setAmbient(ambient);calibration=null;
      $('calibrate').textContent='校正環境音';refreshConnection();
      if(arm)$('armed').checked=true;
      message('校正完成：環境音 '+ambient.toFixed(1)+' dBFS。'+(arm?'掌聲自動施放已開啟。':'請先測試講話與掌聲，再開啟自動施放。'))
    }
    return;
  }
  $('classification').textContent=reading.label;
  energy=reading.level;lastSound=now;
  if($('armed').checked&&reading.qualified)show.triggerApplause(reading.level,now);
}
$('micToggle').addEventListener('click',()=>stream?stopMic():startMic());
// 量測 3 秒環境音，arm 為 true 時校正完自動開啟掌聲施放
function startCalibration(arm=false){
  if(!stream||calibration)return;
  $('armed').checked=false;show.cancelApplause();calibration={end:performance.now()+3000,values:[],arm};refreshConnection();
  message('請保持安靜 3 秒，讓系統量測現場背景音。')
}
$('calibrate').addEventListener('click',()=>startCalibration());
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
$('clear').addEventListener('click',()=>{show.stop();$('armed').checked=false;if(stream)$('armed').dispatchEvent(new Event('change'));launchQueue=[];finaleAt=0;manualEnergy=0;manualUntil=0;energy=0;fireworks.clear()});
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
// 瀏覽器要求使用者先互動才會播放音訊，首次點擊或按鍵時補上
function resumeAudio(){if(context&&context.state==='suspended')context.resume().catch(()=>{})}
for(const type of ['pointerdown','keydown'])document.addEventListener(type,resumeAudio,{capture:true});
window.addEventListener('pagehide',()=>{stream?.getTracks().forEach(t=>t.stop());context?.close().catch(()=>{})});
refreshConnection();
startMic();
requestAnimationFrame(render);
