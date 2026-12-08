import {useEffect,useRef} from 'react';
import type {ExerciseId} from './data';
import type {SpeechPreferences} from './engine';
import {cueAt,cuesFor} from './cues';
import {loadManifest,localVoice} from './AudioGuide';
import {recordingPath} from './audioKey';
import {ownRecording} from './recordings';
import type {Lang} from './i18n';

type Source={url:string;own:boolean}|undefined;
// Same order as AudioGuide's built-in chain: your recording → shipped clip → undefined (the device voice reads it).
async function cueSource(lang:Lang,text:string):Promise<Source>{
 const own=await ownRecording(lang,text);
 if(own)return {url:URL.createObjectURL(own.audio),own:true};
 const path=recordingPath(await loadManifest(),lang,text);
 // Warm the HTTP and service worker caches so the clip starts on time; playback works without it.
 if(path)void fetch(path).catch(()=>{});
 return path?{url:path,own:false}:undefined;
}
export type CueInput={exercise:ExerciseId|undefined;elapsed:number;running:boolean;duration:number;holds:boolean;canHold:boolean;lang:Lang;locale:string;speech:SpeechPreferences;enabled:boolean;blocked:()=>boolean};
// Plays the timer cues for one Player through a single audio element, so a new cue always cuts off the previous one.
// Never calls a live voice API: live (openrouter) mode uses your or the shipped clips, then the device voice.
export function useCues({exercise,elapsed,running,duration,holds,canHold,lang,locale,speech,enabled,blocked}:CueInput){
 const on=enabled&&speech.mode!=='off',clipsMode=speech.mode==='builtin'||speech.mode==='openrouter';
 const audio=useRef<HTMLAudioElement|null>(null);
 const utterance=useRef<SpeechSynthesisUtterance|null>(null);
 const clips=useRef(new Map<string,Promise<Source>>());
 const token=useRef(0);
 const last=useRef('');
 const load=(text:string)=>{let source=clips.current.get(text);if(!source){source=cueSource(lang,text).catch(()=>undefined);clips.current.set(text,source);}return source;};
 function stop(){
  token.current++;
  audio.current?.pause();
  if(utterance.current){utterance.current.onend=utterance.current.onerror=null;utterance.current=null;window.speechSynthesis?.cancel();}
 }
 function speakDevice(text:string){
  const voice=localVoice(locale);
  if(!voice||typeof SpeechSynthesisUtterance==='undefined')return;
  window.speechSynthesis.cancel();
  const phrase=new SpeechSynthesisUtterance(text);
  phrase.voice=voice;phrase.lang=locale;phrase.rate=.9;
  phrase.onend=phrase.onerror=()=>{if(utterance.current===phrase)utterance.current=null;};
  utterance.current=phrase;window.speechSynthesis.speak(phrase);
 }
 async function say(text:string){
  stop();
  if(!on||blocked())return;
  const mine=token.current;
  if(!clipsMode){speakDevice(text);return;}
  const source=await load(text);
  if(mine!==token.current)return;
  if(!source){speakDevice(text);return;}
  const element=audio.current??=new Audio();
  element.src=source.url;
  try{void Promise.resolve(element.play()).catch(()=>{if(mine===token.current)speakDevice(text);});}catch{speakDevice(text);}
 }
 // Preload this exercise's clips; your own recordings become object URLs that are released when the set changes.
 useEffect(()=>{
  if(!on||!clipsMode)return;
  const set=clips.current=new Map<string,Promise<Source>>();
  cuesFor(exercise,{holds,canHold,duration,lang}).forEach(load);
  return ()=>{for(const source of set.values())void source.then(found=>{if(found?.own)URL.revokeObjectURL(found.url);});};
 },[on,clipsMode,exercise,lang,duration,holds,canHold]);
 // Once per timer second (keyed by exercise, so a switch starts fresh); the closing cue plays after the timer stops itself.
 useEffect(()=>{
  const key=exercise+':'+elapsed;
  if(!(running||(duration>0&&elapsed>=duration))||key===last.current)return;
  last.current=key;
  const cue=cueAt(exercise,elapsed,{holds,canHold,duration,lang});
  if(cue)void say(cue);
 },[elapsed,running,exercise]);
 useEffect(()=>{if(!running&&elapsed<duration)stop();},[running]);
 useEffect(()=>{if(!on)stop();},[on]);
 useEffect(()=>stop,[exercise]);
 useEffect(()=>()=>{stop();audio.current?.removeAttribute('src');},[]);
 return {say,stop};
}
