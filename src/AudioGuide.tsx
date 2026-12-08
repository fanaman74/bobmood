import {useEffect,useRef,useState} from 'react';
import {type SpeechPreferences} from './engine';

function localVoice(){
 const voices=window.speechSynthesis?.getVoices()??[];
 return voices.find(v=>v.localService&&v.lang==='en-GB')??voices.find(v=>v.localService&&v.lang.startsWith('en'));
}
export function AudioGuide({text,config,apiKey,label='Listen to instructions'}:{text:string;config:SpeechPreferences;apiKey:string;label?:string}){
 const [url,setUrl]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [speaking,setSpeaking]=useState(false);
 const player=useRef<HTMLAudioElement>(null);
 const request=useRef<AbortController|null>(null);
 const generated=useRef('');
 const utterance=useRef<SpeechSynthesisUtterance|null>(null);
 function stop(){
  request.current?.abort();
  request.current=null;
  player.current?.pause();
  if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis?.cancel();utterance.current=null;}
  setBusy(false);setSpeaking(false);
 }
 useEffect(()=>{
  setUrl('');setStatus('');setBusy(false);setSpeaking(false);
  return ()=>{
   request.current?.abort();request.current=null;
   if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis?.cancel();utterance.current=null;}
   if(generated.current){URL.revokeObjectURL(generated.current);generated.current='';}
  };
 },[text,config.mode,config.model,config.voice,apiKey]);
 useEffect(()=>{
  if(url&&player.current)void player.current.play().catch(()=>{});
 },[url]);
 async function play(){
  setStatus('');
  if(config.mode==='device'){
   const voice=localVoice();
   if(!voice||typeof SpeechSynthesisUtterance==='undefined'){
    setStatus('No installed English voice is available in this browser. You can enable OpenRouter narration in Settings.');
    return;
   }
   const phrase=new SpeechSynthesisUtterance(text);
   phrase.voice=voice;phrase.rate=.88;phrase.lang=voice.lang;
   utterance.current=phrase;
   phrase.onend=()=>{utterance.current=null;setSpeaking(false);};
   phrase.onerror=()=>{utterance.current=null;setSpeaking(false);setStatus('Device voice could not start.');};
   setSpeaking(true);
   window.speechSynthesis.speak(phrase);
   return;
  }
  if(!apiKey.trim()){setStatus('Add an OpenRouter API key in Settings to use narration.');return;}
  if(!config.model.trim()||!config.voice.trim()){setStatus('Choose a speech model and voice in Settings.');return;}
  if(url&&player.current){player.current.currentTime=0;void player.current.play().catch(()=>{});return;}
  const controller=new AbortController();
  request.current=controller;setBusy(true);
  try{
   const response=await fetch('/api/speech',{method:'POST',headers:{Authorization:'Bearer '+apiKey.trim(),'Content-Type':'application/json'},body:JSON.stringify({input:text,model:config.model.trim(),voice:config.voice.trim()}),signal:controller.signal});
   if(!response.ok){
    const failure=await response.json().catch(()=>({}));
    throw Error(typeof failure.error==='string'?failure.error:'OpenRouter audio is unavailable here.');
   }
   if(!response.headers.get('content-type')?.startsWith('audio/'))throw Error('The server did not return playable audio.');
   const audio=await response.blob();
   if(controller.signal.aborted)return;
   generated.current=URL.createObjectURL(audio);
   setUrl(generated.current);
  }catch(error){
   if(!controller.signal.aborted)setStatus(error instanceof Error?error.message:'Could not create audio.');
  }finally{
   if(request.current===controller){request.current=null;setBusy(false);}
  }
 }
 if(config.mode==='off'||!text.trim())return null;
 return <div className="audio-guide">
  <div className="row"><button type="button" className="quiet" disabled={busy||speaking} onClick={()=>void play()}>{busy?'Preparing narration…':label}</button>{(busy||speaking)&&<button type="button" className="quiet" onClick={()=>{stop();setStatus('Narration stopped.');}}>Stop audio</button>}</div>
  {url&&<audio ref={player} src={url} controls preload="metadata" aria-label="Exercise narration"/>}
  {status&&<p role="status" className="small muted">{status}</p>}
 </div>;
}
