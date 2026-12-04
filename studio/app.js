import { defineEngine } from './engine.js';
import { loadSong, SLUG } from './song.js';

const scriptUrl = document.currentScript?.src || location.href;
const encoderUrl = new URL('../browser-render/encoder.min.js?v=1.66.5', scriptUrl).href;
const $ = id => document.getElementById(id);
const canvas=$('stage'), audio=$('song'), scrubber=$('scrubber'), playButton=$('btnPlay');
const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
const slug = params.get('song') || '';
let META, SONG, audioName = 'audio.mp3';
if(capture)document.body.classList.add('capture-mode');
let engine, playing=false, position=0, raf=0, exporting=false, lastDraw=-1, job=null, sourceFile=null, resultUrl=null, resultFile=null;
let encoderPromise;
const ready = initialize();
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
function timeLabel(t){return `${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}`;}
function updateUI(){scrubber.value=position;$('timeReadout').textContent=`${timeLabel(position)} / ${timeLabel(META.duration)}`;}
function draw(t){
  const diagnostic=engine.renderAtTime(Math.max(0,Math.min(META.duration,t)));
  if(!diagnostic.finite)throw new Error('Kamera tidak valid. Muat ulang studio.');
  return diagnostic;
}
function stopPlay(){playing=false;cancelAnimationFrame(raf);audio.pause();playButton.textContent='▶ Putar';}
function tick(now){
  if(!playing||exporting)return;
  position=Math.min(META.duration,audio.currentTime);
  audio.volume=Math.min(1,Math.max(0,(META.duration-position)/.4));
  if(now-lastDraw>=1000/40-1||position>=META.duration){draw(position);updateUI();lastDraw=now;}
  if(position>=META.duration||audio.ended){stopPlay();playButton.textContent='↻ Ulang';return;}
  raf=requestAnimationFrame(tick);
}
async function startPlay(){
  await ready;if(!engine||exporting)return;
  if(position>=META.duration-.02)position=0;
  audio.currentTime=position;audio.volume=1;
  try{await audio.play();playing=true;playButton.textContent='❚❚ Jeda';lastDraw=-1;raf=requestAnimationFrame(tick);}
  catch(error){$('studioState').textContent=error.name==='NotAllowedError'?'Tekan Putar untuk mulai':'Audio belum terbaca';}
}
function seek(t){
  if(!engine||exporting)return null;
  position=Math.max(0,Math.min(META.duration,Number(t)||0));if(!capture)audio.currentTime=position;
  audio.volume=Math.min(1,Math.max(0,(META.duration-position)/.4));
  const diagnostic=draw(position);updateUI();return diagnostic;
}
function showSong({song,dir,audioUrl}){
  const title=song.title||META.author||slug;
  document.title=`${title} — Kinetic Studio`;
  $('songTitle').textContent=title;
  $('songArtist').textContent=song.artist||'Kinetic Studio';
  $('lyricsLink').href=new URL(song.lyrics||'lyrics.txt',dir).href;
  canvas.setAttribute('aria-label',`Animasi kode ${title} pada monitor OLED melengkung`);
  audio.src=audioUrl;audioName=new URL(audioUrl).pathname.split('/').pop();
  $('audioHint').textContent=audioName;
}
async function initialize(){
  try{
    if(!SLUG.test(slug))throw new Error(slug?`Lagu tidak valid: ${slug}`:'Pilih lagu dari daftar.');
    const loaded=await loadSong(new URL(`../songs/${slug}/`,scriptUrl));
    META=loaded.choreo.META;SONG=loaded.song;
    showSong(loaded);
    engine=await defineEngine(loaded.choreo,loaded.envelope).createTypographyEngine(canvas);engine.setQuality('preview');
    window.__motion={...META};
    window.__seek=t=>seek(t);
    window.webContentStudio={ready:true,meta:META,seek:t=>seek(t),reset(config={}){stopPlay();if(config.width&&config.height){canvas.width=config.width;canvas.height=config.height;}engine.setQuality('export');engine.resetState();return seek(0);}};
    scrubber.max=String(META.duration);$('studioState').textContent='Pratinjau siap';playButton.disabled=false;$('btnRender').disabled=false;
    draw(capture?0:.65);updateUI();
  }catch(error){$('studioState').textContent=error.message;$('studioState').classList.add('error');console.error(error);}
}
playButton.onclick=()=>playing?stopPlay():startPlay();
$('btnRestart').onclick=()=>{if(exporting)return;stopPlay();seek(0);startPlay();};
scrubber.oninput=()=>seek(scrubber.value);
audio.addEventListener('ended',()=>{stopPlay();position=META.duration;draw(position);updateUI();playButton.textContent='↻ Ulang';});
document.addEventListener('keydown',event=>{
  if($('exportModal').open){if(event.key==='Escape'&&job)event.preventDefault();return;}
  if(event.code==='Space'){event.preventDefault();playing?stopPlay():startPlay();}
  if(event.key.toLowerCase()==='r')$('btnRestart').click();
  if(event.key.toLowerCase()==='h')document.body.classList.toggle('hide-ui');
});
canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();stopPlay();if(job)job.cancelled=true;$('studioState').textContent='GPU terputus. Muat ulang halaman untuk melanjutkan.';});

function ensureEncoder(){
  if(window.AitakattaEncoder)return Promise.resolve(window.AitakattaEncoder);
  if(!encoderPromise)encoderPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=encoderUrl;
    script.onload=()=>resolve(window.AitakattaEncoder);
    script.onerror=()=>{script.remove();encoderPromise=null;reject(new Error('Encoder belum berhasil dimuat. Periksa koneksi lalu coba lagi.'));};
    document.head.appendChild(script);
  });
  return encoderPromise;
}
function message(text){$('exportStatus').textContent=text;}
function check(){if(job?.cancelled)throw new DOMException('Render dibatalkan.','AbortError');}
function setBusy(busy){
  for(const id of ['exportResolution','exportFps','exportAudio','btnExportStart','btnExportClose'])$(id).disabled=busy;
  $('btnExportCancel').hidden=!busy;
  exporting=busy;
}
async function loadAudio(){
  let data;
  if(sourceFile)data=await sourceFile.arrayBuffer();
  else{try{const response=await fetch(audio.src);if(!response.ok)throw new Error();data=await response.arrayBuffer();}catch(_){throw new Error(`Pilih ${audioName} pada kolom Audio, lalu coba lagi.`);}}
  check();
  const context=new(window.AudioContext||window.webkitAudioContext)();
  try{return await context.decodeAudioData(data);}finally{await context.close();}
}
async function videoConfig(width,height,fps){
  if(!isSecureContext||typeof VideoEncoder==='undefined')throw new Error('Render memerlukan HTTPS dan browser yang mendukung WebCodecs.');
  const codecs=width>=1080&&fps>30?['avc1.64002a','avc1.42002a']:['avc1.640028','avc1.420028'];
  for(const hardwareAcceleration of ['prefer-hardware','no-preference'])for(const codec of codecs){
    const config={codec,width,height,bitrate:width>=1080?10000000:5000000,framerate:fps,latencyMode:'quality',hardwareAcceleration};
    try{if((await VideoEncoder.isConfigSupported(config)).supported)return config;}catch(_){}
  }
  throw new Error('Pilihan ini belum didukung encoder perangkat. Coba 720p / 30 fps.');
}
async function exportMp4(){
  if(job)return;await ready;if(!engine)return;
  job={cancelled:false};stopPlay();setBusy(true);$('exportProgress').value=0;$('exportResult').hidden=true;
  $('exportPreview').pause();$('exportPreview').removeAttribute('src');$('exportPreview').load();
  if(resultUrl)URL.revokeObjectURL(resultUrl);resultUrl=null;resultFile=null;
  const originalSize=[canvas.width,canvas.height];const savedPosition=position;
  let output,wake;
  const started=performance.now();
  try{
    message('Menyiapkan render…');
    const width=Number($('exportResolution').value),height=width*16/9,fps=Number($('exportFps').value);
    const config=await videoConfig(width,height,fps);check();
    const E=await ensureEncoder();check();const decoded=await loadAudio();check();
    // MP3 decoders drop the encoder delay/padding, so the decoded track can be a few tens of ms short; the tail is silence-padded (and faded anyway).
    if(decoded.duration+.5<META.duration)throw new Error(`Audio terlalu pendek (${decoded.duration.toFixed(2)} dtk, butuh ${META.duration.toFixed(2)} dtk). Pilih ${audioName} yang sesuai.`);
    if(!await E.canEncodeAudio('aac',{sampleRate:decoded.sampleRate,numberOfChannels:decoded.numberOfChannels}))E.registerAacEncoder();
    const target=new E.BufferTarget();output=new E.Output({format:new E.Mp4OutputFormat({fastStart:'in-memory'}),target});
    canvas.width=width;canvas.height=height;engine.setQuality('export');engine.resetState();
    $('exportSurface').appendChild(canvas);$('exportSurface').hidden=false;
    const video=new E.CanvasSource(canvas,{codec:'avc',fullCodecString:config.codec,bitrate:config.bitrate,hardwareAcceleration:config.hardwareAcceleration,latencyMode:'quality',keyFrameInterval:2});
    const sound=new E.AudioBufferSource({codec:'aac',bitrate:192000});
    output.addVideoTrack(video,{frameRate:fps});output.addAudioTrack(sound);
    try{wake=await navigator.wakeLock?.request('screen');}catch(_){}
    await output.start();const total=Math.ceil(META.duration*fps);let audioCursor=0;
    for(let frame=0;frame<total;frame++){
      check();while(document.hidden){message('Render dijeda. Kembali ke tab ini untuk melanjutkan.');await new Promise(r=>setTimeout(r,250));check();}
      const t=frame/fps;draw(t);await video.add(t,1/fps);
      const audioEnd=Math.min(Math.round(META.duration*decoded.sampleRate),Math.ceil((t+1/fps)*decoded.sampleRate));
      if(audioCursor<audioEnd){
        const count=audioEnd-audioCursor;
        const chunk=new AudioBuffer({length:count,numberOfChannels:decoded.numberOfChannels,sampleRate:decoded.sampleRate});
        for(let ch=0;ch<decoded.numberOfChannels;ch++){
          const samples=decoded.getChannelData(ch).subarray(audioCursor,audioEnd);chunk.copyToChannel(samples,ch);
          if(audioEnd/decoded.sampleRate>META.duration-.4){const pcm=chunk.getChannelData(ch);for(let i=0;i<count;i++)pcm[i]*=Math.min(1,Math.max(0,(META.duration-(audioCursor+i)/decoded.sampleRate)/.4));}
        }
        await sound.add(chunk);audioCursor=audioEnd;
      }
      if(frame%4===0||frame===total-1){
        $('exportProgress').value=(frame+1)/total*98;
        const rate=(frame+1)/Math.max(.1,(performance.now()-started)/1000);
        message(`${Math.round($('exportProgress').value)}% · ${frame+1}/${total} frame · ${rate.toFixed(1)} frame/detik proses · ${config.hardwareAcceleration==='prefer-hardware'?'encoder hardware':'encoder browser'}`);
        await yieldUI();
      }
    }
    check();message('Menyatukan video dan audio…');video.close();sound.close();await output.finalize();check();
    const name=`${META.exportName || slug || 'kinetic-studio'}-${width}x${height}-${fps}fps.mp4`;
    resultFile=new File([target.buffer],name,{type:'video/mp4'});resultUrl=URL.createObjectURL(resultFile);
    $('exportDownload').href=resultUrl;$('exportDownload').download=name;$('exportPreview').src=resultUrl;
    $('exportResult').hidden=false;$('exportProgress').value=100;
    $('btnExportShare').hidden=!navigator.canShare?.({files:[resultFile]});
    message(`Selesai · ${width}×${height} · ${fps} fps · ${(resultFile.size/1048576).toFixed(1)} MB · video + audio`);
    $('exportDownload').click();
  }catch(error){if(output)await output.cancel().catch(()=>{});message(error.name==='AbortError'?'Render dibatalkan.':error.message||'Render gagal. Coba lagi pada 720p.');}
  finally{
    $('video-stage').appendChild(canvas);$('exportSurface').hidden=true;
    canvas.width=originalSize[0];canvas.height=originalSize[1];engine.setQuality('preview');engine.resetState();
    setBusy(false);position=savedPosition;draw(position||.65);updateUI();
    await wake?.release().catch(()=>{});job=null;
  }
}
$('btnRender').onclick=()=>{stopPlay();$('exportModal').showModal();};
$('btnExportClose').onclick=()=>$('exportModal').close();
$('exportModal').addEventListener('cancel',event=>{if(job)event.preventDefault();});
$('btnExportStart').onclick=exportMp4;
$('btnExportCancel').onclick=()=>{if(job)job.cancelled=true;};
$('exportAudio').onchange=()=>{sourceFile=$('exportAudio').files[0]||null;};
$('btnExportShare').onclick=async()=>{if(resultFile)try{await navigator.share({files:[resultFile],title:SONG?.title||'Kinetic studio'});}catch(error){if(error.name!=='AbortError')message('Simpan MP4 melalui tombol Unduh.');}};
window.addEventListener('pagehide',()=>{if(job)job.cancelled=true;});
