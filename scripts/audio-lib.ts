// Pure planning and the OpenRouter request for scripts/audio.ts. No file system access here, so vitest can cover it directly.
import {audioKey,textKey,type AudioManifest,type ManifestLanguage,type VoiceConfig} from '../src/audioKey';
import type {Lang} from '../src/i18n/translate';
export const speechUrl='https://openrouter.ai/api/v1/audio/speech';
export const modelsUrl='https://openrouter.ai/api/v1/audio/speech/models';
export const maxInput=2400; // server/speech.mjs rejects longer inputs; generated files must stay playable through live mode too.
export type Sample={lang:Lang;model:string;voice:string;speed?:number;instructions?:string};
export type AudioConfig={languages:Partial<Record<Lang,VoiceConfig|null>>;samples:Sample[]};
export type PlanEntry={text:string;textKey:string;file:string;exists:boolean};
export type LanguagePlan={lang:Lang;config:VoiceConfig;entries:PlanEntry[];generate:PlanEntry[];characters:number;generateCharacters:number;prune:string[]};
export const generatedName=/^[0-9a-f]{14}\.mp3$/;

const isVoice=(value:unknown):value is VoiceConfig=>!!value&&typeof value==='object'&&typeof (value as VoiceConfig).model==='string'&&!!(value as VoiceConfig).model.trim()&&typeof (value as VoiceConfig).voice==='string'&&!!(value as VoiceConfig).voice.trim();
// Returns the usable voice for a language, or undefined when it is null/placeholder. Throws on malformed optional fields.
export function voiceFor(config:AudioConfig,lang:Lang):VoiceConfig|undefined{
 const value=config.languages?.[lang];
 if(!isVoice(value))return undefined;
 if(value.speed!==undefined&&(typeof value.speed!=='number'||!(value.speed>0)))throw Error(`audio.config.json: ${lang}.speed must be a positive number.`);
 if(value.instructions!==undefined&&typeof value.instructions!=='string')throw Error(`audio.config.json: ${lang}.instructions must be a string.`);
 return {model:value.model.trim(),voice:value.voice.trim(),...value.speed!==undefined&&{speed:value.speed},...value.instructions?.trim()&&{instructions:value.instructions.trim()}};
}
// existing: mp3 file names already in public/audio/{lang}/.
export function planLanguage(lang:Lang,config:VoiceConfig,texts:string[],existing:Iterable<string>,force=false,previous?:ManifestLanguage):LanguagePlan{
 const have=new Set(existing),seen=new Map<string,string>();
 const sameVoice=previous&&(['model','voice','speed','instructions'] as const).every(field=>previous[field]===config[field]);
 const entries=[...new Set(texts.map(text=>text.normalize('NFC').trim()).filter(Boolean))].map(text=>{
  if(text.length>maxInput)throw Error(`A ${lang} narration has ${text.length} characters; the limit is ${maxInput}: "${text.slice(0,60)}…"`);
  const key=textKey(text);
  if(seen.has(key))throw Error(`Text key collision in ${lang}: "${seen.get(key)!.slice(0,40)}" and "${text.slice(0,40)}".`);
  seen.set(key,text);
  const saved=sameVoice?previous.files?.[key]:undefined;
  const file=saved&&generatedName.test(saved)&&have.has(saved)?saved:audioKey(lang,config,text)+'.mp3';
  return {text,textKey:key,file,exists:have.has(file)};
 });
 const generate=entries.filter(entry=>force||!entry.exists),referenced=new Set(entries.map(entry=>entry.file));
 const sum=(list:PlanEntry[])=>list.reduce((total,entry)=>total+entry.text.length,0);
 return {lang,config,entries,generate,characters:sum(entries),generateCharacters:sum(generate),prune:pruneSelection([...have],referenced)};
}
// Recordings on disk that no current narration references (old wording or old voice settings).
// Only names this tool writes (14 hex characters + .mp3) qualify, so a hand-placed file or a stray path is never removed.
export const pruneSelection=(files:string[],referenced:Set<string>)=>files.filter(file=>generatedName.test(file)&&!referenced.has(file)).sort();
// Only lists files that exist after generation, so a failed request leaves that text on the device-voice fallback.
export function buildManifest(plans:LanguagePlan[],present:(lang:Lang,file:string)=>boolean):AudioManifest{
 const languages:AudioManifest['languages']={};
 for(const plan of plans){
  const files=Object.fromEntries(plan.entries.filter(entry=>present(plan.lang,entry.file)).map(entry=>[entry.textKey,entry.file]).sort(([a],[b])=>a.localeCompare(b)));
  const entry:ManifestLanguage={...plan.config,files};
  languages[plan.lang]=entry;
 }
 return {version:1,languages};
}
export const describePlan=(plan:LanguagePlan,prune:boolean)=>[
 `${plan.lang}: ${plan.config.model} · ${plan.config.voice}${plan.config.speed?` · speed ${plan.config.speed}`:''}${plan.config.instructions?' · with instructions':''}`,
 `  ${plan.entries.length} narrations, ${plan.characters} characters in total`,
 `  ${plan.generate.length} to generate (${plan.generateCharacters} characters), ${plan.entries.length-plan.generate.length} already present`,
 ...plan.generate.map(entry=>`    + ${entry.file}  ${JSON.stringify(entry.text.length>70?entry.text.slice(0,70)+'…':entry.text)}`),
 ...plan.prune.length?[`  ${plan.prune.length} unreferenced file(s)${prune?' to remove':' (pass --prune to remove)'}`,...plan.prune.map(file=>`    - ${file}`)]:[]
].join('\n');
export const requestBody=(config:VoiceConfig,input:string)=>({model:config.model,input,voice:config.voice,response_format:'mp3',...config.speed!==undefined&&{speed:config.speed},...config.instructions&&{instructions:config.instructions}});
const isMp3=(bytes:Uint8Array)=>bytes.length>3&&((bytes[0]===0x49&&bytes[1]===0x44&&bytes[2]===0x33)||(bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0));
export class SpeechError extends Error{retry:boolean;constructor(message:string,retry=false){super(message);this.retry=retry;}}
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
// One MP3 from OpenRouter. Retries 429, 5xx, timeouts, and network errors with exponential backoff; never includes the key in errors.
export async function synthesize(input:string,config:VoiceConfig,apiKey:string,{fetcher=fetch as Fetcher,attempts=4,timeout=30000,wait=(ms:number)=>new Promise(done=>setTimeout(done,ms))}:{fetcher?:Fetcher;attempts?:number;timeout?:number;wait?:(ms:number)=>Promise<unknown>}={}):Promise<Uint8Array>{
 for(let attempt=1;;attempt++){
  try{
   let response:Response;
   try{response=await fetcher(speechUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json',Accept:'audio/mpeg'},body:JSON.stringify(requestBody(config,input))});}
   catch(error){throw new SpeechError((error as Error)?.name==='TimeoutError'?`timed out after ${timeout/1000}s`:'network error: '+((error as Error)?.message??error),true);}
   if(!response.ok){
    const detail=await response.text().catch(()=>'');
    let message=detail.slice(0,300);
    try{const parsed=JSON.parse(detail);message=parsed?.error?.message??parsed?.error??parsed?.message??message;}catch{}
    throw new SpeechError(`HTTP ${response.status}: ${typeof message==='string'?message:JSON.stringify(message)}`,response.status===429||response.status>=500);
   }
   const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()??'';
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(!type.startsWith('audio/')&&type!=='application/octet-stream')throw new SpeechError(`expected audio, got content-type "${type||'none'}"`);
   if(!bytes.length)throw new SpeechError('empty audio response',true);
   if(!isMp3(bytes))throw new SpeechError('response is not an MP3 file');
   return bytes;
  }catch(error){
   if(!(error instanceof SpeechError)||!error.retry||attempt>=attempts)throw error;
   await wait(1000*2**(attempt-1));
  }
 }
}
// Runs tasks with a fixed number in flight; collects failures instead of stopping at the first one.
export async function pool<T>(items:T[],limit:number,task:(item:T,index:number)=>Promise<void>){
 const failures:{item:T;error:unknown}[]=[];let next=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const index=next++;try{await task(items[index],index);}catch(error){failures.push({item:items[index],error});}}}));
 return failures;
}
// The catalog's shape is not documented in detail; find the model wherever the list lives and return it raw.
export function findModel(catalog:unknown,id:string):Record<string,unknown>|undefined{
 const list=Array.isArray(catalog)?catalog:Array.isArray((catalog as {data?:unknown})?.data)?(catalog as {data:unknown[]}).data:Array.isArray((catalog as {models?:unknown})?.models)?(catalog as {models:unknown[]}).models:[];
 return list.find((model):model is Record<string,unknown>=>!!model&&typeof model==='object'&&[(model as Record<string,unknown>).id,(model as Record<string,unknown>).slug,(model as Record<string,unknown>).canonical_slug].includes(id));
}
export function modelIds(catalog:unknown):string[]{
 const list=Array.isArray(catalog)?catalog:(catalog as {data?:unknown[]})?.data??(catalog as {models?:unknown[]})?.models??[];
 return Array.isArray(list)?list.map(model=>String((model as {id?:unknown})?.id??(model as {slug?:unknown})?.slug??'')).filter(Boolean):[];
}
// Collects every array that looks like a voice list, at any depth, keyed by where it was found.
export function voiceLists(model:unknown,path='',found:[string,unknown[]][]=[]):[string,unknown[]][]{
 if(Array.isArray(model)){if(/voice/i.test(path))found.push([path,model]);return found;}
 if(model&&typeof model==='object')for(const [key,value] of Object.entries(model))voiceLists(value,path?path+'.'+key:key,found);
 return found;
}
export const sampleName=(sample:Sample)=>[sample.lang,sample.model,sample.voice].map(part=>part.replace(/[^\w.-]+/g,'_')).join('-')+'.mp3';
