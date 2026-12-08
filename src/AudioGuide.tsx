import {useEffect,useRef,useState} from 'react';
import {type SpeechPreferences} from './engine';
import {recordingPath,type AudioManifest} from './audioKey';
import {useT,type Key,type Lang} from './i18n';
import {ownRecording} from './recordings';

// Installed local voice for a BCP 47 tag: exact language-region first, then any voice of the same language.
export function localVoice(locale:string,voices=window.speechSynthesis?.getVoices()??[]){
 const tag=(value:string)=>value.replace('_','-').toLowerCase();
 const local=voices.filter(v=>v.localService);
 return local.find(v=>tag(v.lang)===tag(locale))??local.find(v=>tag(v.lang).split('-')[0]===tag(locale).split('-')[0]);
}
// The list of shipped recordings (public/audio/manifest.json, written by npm run audio:generate). Fetched once per page load;
// a failed fetch is forgotten so the next Listen tries again, and a missing or malformed manifest means "no recordings".
let manifestRequest:Promise<AudioManifest|null>|undefined;
export function loadManifest(){
 manifestRequest??=fetch('/audio/manifest.json',{cache:'no-cache'}).then(async response=>{
  if(!response.ok)throw Error('manifest '+response.status);
  const manifest=await response.json();
  return manifest?.version===1&&manifest.languages&&typeof manifest.languages==='object'?manifest as AudioManifest:null;
 }).catch(()=>{manifestRequest=undefined;return null;});
 return manifestRequest;
}
export const forgetManifest=()=>{manifestRequest=undefined;};
const start=(element:HTMLAudioElement)=>{try{void Promise.resolve(element.play()).catch(()=>{});}catch{/* autoplay refused: the controls stay available */}};

// mode builtin: your own recording (made in Settings, this browser only) → shipped recording → device voice. openrouter: live voice for this language (needs key, model and voice) → builtin chain.
// stopSignal: any change stops playback (Player bumps it when the timer starts). onActive: whether narration is loading or audible.
export function AudioGuide({text,config,apiKey,lang,locale,label,stopSignal=0,onActive}:{text:string;config:SpeechPreferences;apiKey:string;lang:Lang;locale:string;label?:string;stopSignal?:number;onActive?:(active:boolean)=>void}){
 const {t}=useT();
 const [url,setUrl]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [speaking,setSpeaking]=useState(false);
 const [playing,setPlaying]=useState(false);
 const player=useRef<HTMLAudioElement>(null);
 const request=useRef<AbortController|null>(null);
 const generated=useRef('');
 const utterance=useRef<SpeechSynthesisUtterance|null>(null);
 const live=config.voices?.[lang]??{model:'',voice:''};
 function stop(){
  request.current?.abort();
  request.current=null;
  player.current?.pause();
  if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis?.cancel();utterance.current=null;}
  setBusy(false);setSpeaking(false);setPlaying(false);
 }
 const active=busy||speaking||playing;
 const reported=useRef(onActive);reported.current=onActive;
 useEffect(()=>{reported.current?.(active);},[active]);
 useEffect(()=>()=>reported.current?.(false),[]);
 const firstSignal=useRef(stopSignal);
 useEffect(()=>{if(stopSignal!==firstSignal.current){firstSignal.current=stopSignal;stop();}},[stopSignal]);
 useEffect(()=>{
  setUrl('');setStatus('');setBusy(false);setSpeaking(false);setPlaying(false);
  return ()=>{
   request.current?.abort();request.current=null;
   if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis?.cancel();utterance.current=null;}
   if(generated.current){URL.revokeObjectURL(generated.current);generated.current='';}
  };
 },[text,lang,locale,config.mode,live.model,live.voice,live.format,apiKey]);
 useEffect(()=>{
  if(url&&player.current)start(player.current);
 },[url]);
 // note: why an earlier choice was skipped; shown alongside whatever ends up playing.
 function speakDevice(note=''){
  const voice=localVoice(locale);
  if(!voice||typeof SpeechSynthesisUtterance==='undefined'){setStatus([note,t('audio.noVoice')].filter(Boolean).join(' '));return;}
  const phrase=new SpeechSynthesisUtterance(text);
  phrase.voice=voice;phrase.rate=.88;phrase.lang=locale;
  utterance.current=phrase;
  phrase.onend=()=>{utterance.current=null;setSpeaking(false);};
  phrase.onerror=()=>{utterance.current=null;setSpeaking(false);setStatus(t('audio.deviceFailed'));};
  setStatus(note);setSpeaking(true);
  window.speechSynthesis.speak(phrase);
 }
 // Runs one audio download; returns undefined when it was cancelled.
 async function download(run:(signal:AbortSignal)=>Promise<Blob|undefined>){
  request.current?.abort();
  const controller=new AbortController();
  request.current=controller;setBusy(true);
  if(generated.current){
   player.current?.pause();
   URL.revokeObjectURL(generated.current);
   generated.current='';
   setUrl('');
  }
  try{
   const audio=await run(controller.signal);
   if(controller.signal.aborted)return undefined;
   generated.current=audio?URL.createObjectURL(audio):'';
   setUrl(generated.current);
   return true;
  }catch(error){
   if(controller.signal.aborted)return undefined;
   throw error;
  }finally{
   if(request.current===controller){request.current=null;setBusy(false);}
  }
 }
 async function playBuiltin(note=''){
  let useDevice=false;
  try{
   const done=await download(async signal=>{
    const own=await ownRecording(lang,text);
    if(signal.aborted||own)return own?.audio;
    const path=recordingPath(await loadManifest(),lang,text);
    if(signal.aborted)return;
    if(!path){useDevice=true;return;}
    // Fetch the whole file so the service worker can keep a complete copy for offline use.
    const response=await fetch(path,{signal});
    if(!response.ok||!/^audio\//.test(response.headers.get('content-type')??''))throw Error('recording '+response.status);
    return response.blob();
   });
   if(done&&useDevice)speakDevice(note||t('audio.deviceFallback'));
   else if(done)setStatus(note);
  }catch{speakDevice(t('audio.recordingFailed'));}
 }
 async function playLive(){
  try{
   await download(async signal=>{
    const response=await fetch('/api/speech',{method:'POST',headers:{Authorization:'Bearer '+apiKey.trim(),'Content-Type':'application/json'},body:JSON.stringify({input:text,model:live.model.trim(),voice:live.voice.trim(),format:live.format}),signal});
    if(!response.ok){
     const failure=await response.json().catch(()=>({}));
     throw Error(typeof failure.error==='string'?failure.error:t('audio.unavailable'));
    }
    if(!response.headers.get('content-type')?.startsWith('audio/'))throw Error(t('audio.notAudio'));
    return response.blob();
   });
  }catch(error){setStatus(error instanceof Error&&error.message?error.message:t('audio.failed'));}
 }
 async function play(){
  setStatus('');
  if(config.mode==='device'){speakDevice();return;}
  if(config.mode==='openrouter'){
   if(apiKey.trim()&&live.model.trim()&&live.voice.trim()){
    if(url&&player.current){player.current.currentTime=0;start(player.current);return;}
    await playLive();return;
   }
   // Live mode is set up per language: without this language's voice (or a key) nothing is sent; the built-in chain plays instead.
   await playBuiltin(t(apiKey.trim()?'audio.liveNeedsVoice':'audio.liveNeedsKey',{language:t(`lang.${lang}` as Key)}));
   return;
  }
  await playBuiltin();
 }
 if(config.mode==='off'||!text.trim())return null;
 return <div className="audio-guide">
  <div className="row"><button type="button" className="quiet" disabled={busy||speaking} onClick={()=>void play()}>{busy?t('audio.preparing'):label??t('audio.listen')}</button>{(busy||speaking)&&<button type="button" className="quiet" onClick={()=>{stop();setStatus(t('audio.stopped'));}}>{t('audio.stop')}</button>}</div>
  {url&&<audio ref={player} src={url} controls preload="metadata" aria-label={t('audio.aria')} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}/>}
  {status&&<p role="status" className="small muted">{status}</p>}
 </div>;
}
