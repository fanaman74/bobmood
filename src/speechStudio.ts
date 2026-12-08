// OpenRouter text-to-speech for Settings: key check, the speech model catalog, previews, and making recordings of your own.
// Audio always goes through the site's /api/speech proxy (MP3 only), the same path live narration uses.
import {LocalizedError,type Key,type Lang} from './i18n/translate';
import {recordingId,saveRecording} from './recordings';
import type {LiveVoice} from './engine';
const api='https://openrouter.ai/api/v1';
export type SpeechModel={id:string;name:string;voices:string[];price?:number;format?:'wav'};
type Fetcher=typeof fetch;
const fail=(key:Key,params?:Record<string,string|number>)=>{throw new LocalizedError(key,params);};

async function getJson(url:string,key:string,fetcher:Fetcher){
 let response:Response;
 try{response=await fetcher(url,{headers:key?{Authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(12000),redirect:'error'});}
 catch{return fail('error.unreachable');}
 if(response.status===401||response.status===403)fail('error.auth',{status:response.status});
 if(!response.ok)fail('error.status',{status:response.status});
 return response.json();
}
type Raw={id?:unknown;name?:unknown;output_modalities?:unknown;pricing?:{prompt?:unknown;completion?:unknown}};
type Param={values?:unknown};
const strings=(value:unknown)=>Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'&&!!item.trim()):[];
// Reads the public speech catalog (data[].output_modalities[type=speech].supported_parameters). A model that lists its
// formats without MP3 or WAV (raw PCM only) cannot play in a browser, so it is left out; WAV-only models (Gemini TTS) play as WAV. An unlisted voice set stays [].
export function parseSpeechModels(catalog:unknown,pricing?:unknown):SpeechModel[]{
 const list=(catalog as {data?:unknown})?.data;
 if(!Array.isArray(list))return fail('error.modelList');
 const prices=new Map<string,number>();
 const priced=(pricing as {data?:unknown})?.data;
 for(const model of (Array.isArray(priced)?priced:[]) as Raw[]){
  // Per-character pricing (a prompt price, no audio-token price) is the only kind that can be estimated from the text.
  const prompt=Number(model?.pricing?.prompt),completion=Number(model?.pricing?.completion??0);
  if(typeof model?.id==='string'&&Number.isFinite(prompt)&&prompt>=0&&completion===0)prices.set(model.id,prompt);
 }
 return list.flatMap((model:Raw)=>{
  if(typeof model?.id!=='string')return [];
  const speech=Array.isArray(model.output_modalities)?model.output_modalities.find((item:{type?:unknown})=>item?.type==='speech') as {supported_parameters?:Record<string,Param>}|undefined:undefined;
  const params=speech?.supported_parameters??{};
  const formats=strings(params.response_format?.values).map(format=>format.toLowerCase());
  if(formats.length&&!formats.includes('mp3')&&!formats.includes('wav'))return [];
  return [{id:model.id,name:typeof model.name==='string'?model.name:model.id,voices:strings(params.voice?.values),...prices.has(model.id)&&{price:prices.get(model.id)},...!formats.includes('mp3')&&formats.includes('wav')&&{format:'wav' as const}}];
 }).sort((a,b)=>a.name.localeCompare(b.name));
}
// Checks the key itself (no charge), then loads the catalog. Pricing is optional: without it the cost is shown as unknown.
export async function testSpeechKey(key:string,fetcher:Fetcher=fetch){
 const token=key.trim();
 if(!token)fail('error.apiKey');
 const start=performance.now();
 const check=await getJson(api+'/key',token,fetcher);
 if(!check?.data||typeof check.data!=='object'||Array.isArray(check.data))fail('error.keyCheck');
 return {models:await loadSpeechModels(token,fetcher),ms:Math.round(performance.now()-start)};
}
// The speech catalog and its prices are public, so Settings can list models and voices before any key is entered.
export async function loadSpeechModels(key='',fetcher:Fetcher=fetch){
 const [catalog,pricing]=await Promise.all([getJson(api+'/audio/speech/models',key,fetcher),getJson(api+'/models?output_modalities=speech',key,fetcher).catch(()=>undefined)]);
 return parseSpeechModels(catalog,pricing);
}
// Voice IDs such as "nl-NL-Sander:MAI-Voice-2.1-Flash" read as "Sander (nl-NL)"; others stay as they are.
export function voiceLabel(voice:string){const match=/^([a-z]{2,3}-[A-Z]{2})-([^:]+):/.exec(voice);return match?`${match[2]} (${match[1]})`:voice;}
const prefixes:Record<Lang,RegExp>={en:/^(?:en|gb|us)[-_]/i,fr:/^fr[-_]/i,nl:/^nl[-_]/i};
export const voiceFits=(lang:Lang,voice:string)=>prefixes[lang].test(voice);
const proxyErrors:Record<number,Key>={401:'studio.error.auth',402:'studio.error.credits',429:'studio.error.rate',422:'studio.error.voice',400:'studio.error.voice',504:'studio.error.timeout'};
// One MP3 through /api/speech. Errors are localized by status; only OpenRouter's own reason for a rejected model/voice is passed on.
export async function synthesize(text:string,voice:LiveVoice,key:string,signal?:AbortSignal,fetcher:Fetcher=fetch){
 let response:Response;
 const deadline=AbortSignal.timeout(60000);
 try{response=await fetcher('/api/speech',{method:'POST',headers:{Authorization:'Bearer '+key.trim(),'Content-Type':'application/json'},body:JSON.stringify({input:text,model:voice.model.trim(),voice:voice.voice.trim(),format:voice.format}),signal:signal?AbortSignal.any([signal,deadline]):deadline});}
 catch(error){if(signal?.aborted)throw error;return fail(deadline.aborted?'studio.error.timeout':'studio.error.network');}
 if(!response.ok){
  const failure=await response.json().catch(()=>({}));
  const key=proxyErrors[response.status]??'studio.error.failed';
  return typeof failure?.detail==='string'&&failure.detail&&response.status===422?fail('studio.error.detail',{detail:failure.detail}):fail(key);
 }
 if(!response.headers.get('content-type')?.startsWith('audio/'))fail('studio.error.failed');
 const audio=await response.blob();
 if(!audio.size)fail('studio.error.failed');
 return audio;
}
export type Job={lang:Lang;text:string};
export type JobState={state:'waiting'|'working'|'done'|'failed';error?:unknown};
export const jobId=(job:Job)=>recordingId(job.lang,job.text);
// Makes recordings with a fixed number of requests in flight. Each success is saved at once, so a later failure or a cancel
// keeps what is done; a failure leaves the previous recording (yours or the shipped one) in place.
export async function generateRecordings({jobs,voices,key,concurrency=2,signal,update,fetcher=fetch}:{jobs:Job[];voices:Record<Lang,LiveVoice>;key:string;concurrency?:number;signal?:AbortSignal;update:(id:string,state:JobState)=>void;fetcher?:Fetcher}){
 let next=0,done=0;const failed:Job[]=[];
 async function worker(){
  while(next<jobs.length&&!signal?.aborted){
   const job=jobs[next++],id=jobId(job),voice=voices[job.lang];
   update(id,{state:'working'});
   try{
    const audio=await synthesize(job.text,voice,key,signal,fetcher);
    if(signal?.aborted){update(id,{state:'waiting'});break;}
    await saveRecording({id,lang:job.lang,textKey:id.slice(job.lang.length+1),model:voice.model.trim(),voice:voice.voice.trim(),created:Date.now(),size:audio.size,audio});
    done++;update(id,{state:'done'});
   }catch(error){
    if(signal?.aborted){update(id,{state:'waiting'});break;}
    failed.push(job);update(id,{state:'failed',error});
   }
  }
 }
 await Promise.all(Array.from({length:Math.max(1,Math.min(concurrency,jobs.length))},worker));
 return {done,failed};
}
// Estimated USD for per-character models; undefined when the catalog gives no such price.
export const estimate=(characters:number,model?:SpeechModel)=>model?.price===undefined?undefined:characters*model.price;
