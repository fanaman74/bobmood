import {useEffect,useMemo,useRef,useState} from 'react';
import type {LiveVoice,SpeechPreferences} from './engine';
import {loadManifest} from './AudioGuide';
import {recordingPath} from './audioKey';
import {recordingEntries} from './narration';
import {recordings,recordingId,type RecordingInfo} from './recordings';
import {estimate,generateRecordings,jobId,loadSpeechModels,synthesize,testSpeechKey,voiceFits,voiceLabel,type Job,type JobState,type SpeechModel} from './speechStudio';
import {errorText,langs,translate,useT,type Lang} from './i18n';

const configured=(voice?:LiveVoice)=>!!(voice?.model.trim()&&voice.voice.trim());

// Model and voice for one language, with a short spoken sample in that language through /api/speech.
function VoiceFields({code,voice,models,apiKey,onChange}:{code:Lang;voice:LiveVoice;models?:SpeechModel[];apiKey:string;onChange:(voice:LiveVoice)=>void}){
 const {t,lang}=useT();
 const name=translate(lang,`lang.${code}`);
 const [url,setUrl]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const request=useRef<AbortController|null>(null);
 const player=useRef<HTMLAudioElement>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 useEffect(()=>{if(url)void Promise.resolve(player.current?.play()).catch(()=>{});},[url]);
 const model=models?.find(item=>item.id===voice.model.trim());
 const edit=(patch:Partial<LiveVoice>)=>{request.current?.abort();setStatus('');setUrl('');onChange({...voice,...patch});};
 async function preview(){
  request.current?.abort();
  const controller=new AbortController();request.current=controller;
  setBusy(true);setStatus(t('studio.previewing'));
  try{
   const audio=await synthesize(translate(code,'settings.previewText'),{...voice,format:model?model.format:voice.format},apiKey,controller.signal);
   setUrl(URL.createObjectURL(audio));setStatus(t('studio.previewReady',{language:name}));
  }catch(error){if(!controller.signal.aborted)setStatus(errorText(lang,error,'studio.error.failed'));}
  finally{if(request.current===controller){request.current=null;setBusy(false);}}
 }
 const matching=model?.voices.filter(id=>voiceFits(code,id))??[],other=model?.voices.filter(id=>!voiceFits(code,id))??[];
 return <fieldset className="flow compact">
  <legend>{t('settings.liveVoiceFor',{language:name})}</legend>
  {models?<label className="field">{t('settings.speechModel')} ({name})<select value={voice.model} onChange={event=>edit({model:event.target.value,voice:'',format:models.find(item=>item.id===event.target.value)?.format})}>
   <option value="">{t('studio.chooseModel')}</option>
   {voice.model&&!model&&<option value={voice.model}>{t('studio.notListed',{id:voice.model})}</option>}
   {models.map(item=><option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
  </select></label>
  :<label className="field">{t('settings.speechModel')} ({name})<input value={voice.model} onChange={event=>edit({model:event.target.value,format:undefined})}/></label>}
  {model?.voices.length?<label className="field">{t('settings.voice')} ({name})<select value={voice.voice} onChange={event=>edit({voice:event.target.value})}>
   <option value="">{t('studio.chooseVoice')}</option>
   {voice.voice&&!model.voices.includes(voice.voice)&&<option value={voice.voice}>{t('studio.notListed',{id:voice.voice})}</option>}
   {matching.length>0&&<optgroup label={t('studio.voicesFor',{language:name})}>{matching.map(id=><option key={id} value={id}>{voiceLabel(id)}</option>)}</optgroup>}
   {other.length>0&&<optgroup label={t('studio.otherVoices')}>{other.map(id=><option key={id} value={id}>{voiceLabel(id)}</option>)}</optgroup>}
  </select></label>
  :<label className="field">{t('settings.voice')} ({name})<input value={voice.voice} onChange={event=>edit({voice:event.target.value})}/></label>}
  {model&&!model.voices.length&&<p className="small muted">{t('studio.voiceManual')}</p>}
  {!configured(voice)&&<p className="small muted">{t('settings.liveUnset',{language:name})}</p>}
  <div className="row"><button type="button" className="quiet" disabled={busy||!configured(voice)||!apiKey.trim()} onClick={()=>void preview()}>{busy?t('audio.preparing'):t('studio.preview',{language:name})}</button>
   {busy&&<button type="button" className="quiet" onClick={()=>{request.current?.abort();request.current=null;setBusy(false);setStatus(t('audio.stopped'));}}>{t('audio.stop')}</button>}</div>
  {url&&<audio ref={player} src={url} controls preload="metadata" aria-label={t('studio.previewAria',{language:name})}/>}
  {status&&<p role="status" className="small muted">{status}</p>}
 </fieldset>;
}

// What a narration plays today in Built-in mode on this device.
type Source='yours'|'shipped'|'device';
function RecordingStudio({saved,apiKey,draftKey,dirty,models}:{saved:SpeechPreferences;apiKey:string;draftKey:string;dirty:boolean;models?:SpeechModel[]}){
 const {t,lang}=useT();
 const [scope,setScope]=useState<Lang|'all'>(lang);
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const [jobs,setJobs]=useState<Record<string,JobState>>({});
 const [own,setOwn]=useState<Map<string,RecordingInfo>>(new Map());
 const [shipped,setShipped]=useState<Set<string>>(new Set());
 const [running,setRunning]=useState(false);
 const [stopping,setStopping]=useState(false);
 const [status,setStatus]=useState('');
 const [failed,setFailed]=useState<Job[]>([]);
 const busy=useRef(false);
 const controller=useRef<AbortController|null>(null);
 const ready=langs.filter(code=>configured(saved.voices[code]));
 const scoped=scope==='all'?ready:[scope];
 const groups=useMemo(()=>scoped.map(code=>({code,entries:recordingEntries(code).map(entry=>({...entry,id:recordingId(code,entry.text)}))})),[scoped.join()]);
 const visible=groups.flatMap(group=>group.entries.map(entry=>({...entry,lang:group.code})));
 const chosen=visible.filter(entry=>selected.has(entry.id));
 const characters=chosen.reduce((sum,entry)=>sum+entry.text.length,0);
 async function refresh(){
  try{setOwn(new Map((await recordings().list()).map(item=>[item.id,item])));}catch{setOwn(new Map());}
 }
 useEffect(()=>{
  let live=true;void refresh();
  void loadManifest().then(manifest=>{if(live)setShipped(new Set(langs.flatMap(code=>recordingEntries(code).filter(entry=>recordingPath(manifest,code,entry.text)).map(entry=>recordingId(code,entry.text)))));});
  return ()=>{live=false;controller.current?.abort();};
 },[]);
 const source=(id:string):Source=>own.has(id)?'yours':shipped.has(id)?'shipped':'device';
 const all=visible.length>0&&visible.every(entry=>selected.has(entry.id));
 const some=visible.some(entry=>selected.has(entry.id));
 const toggleAll=()=>setSelected(current=>{const next=new Set(current);visible.forEach(entry=>all?next.delete(entry.id):next.add(entry.id));return next;});
 const toggle=(id:string)=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;});
 const missing=[...new Set(chosen.map(entry=>entry.lang))].filter(code=>!configured(saved.voices[code]));
 const blocked=!apiKey.trim()&&!draftKey.trim()?t('studio.needKey'):dirty?t('studio.needSave'):missing.length?t('studio.needVoice',{language:translate(lang,`lang.${missing[0]}`)}):'';
 const costs=[...new Set(chosen.map(entry=>entry.lang))].map(code=>estimate(chosen.filter(entry=>entry.lang===code).reduce((sum,entry)=>sum+entry.text.length,0),models?.find(item=>item.id===saved.voices[code].model.trim())));
 const money=new Intl.NumberFormat(lang,{style:'currency',currency:'USD',maximumSignificantDigits:2});
 const cost=!models?t('studio.costNeedsTest'):costs.every(value=>value!==undefined)?t('studio.cost',{cost:money.format(costs.reduce((sum,value)=>sum+value!,0))}):t('studio.costUnknown');
 async function run(list:Job[]){
  // The ref, not state, guards against a double click starting a second batch before React re-renders.
  if(busy.current||!list.length||blocked)return;
  busy.current=true;setRunning(true);setStopping(false);setFailed([]);setStatus('');
  const abort=new AbortController();controller.current=abort;
  setJobs(Object.fromEntries(list.map(job=>[jobId(job),{state:'waiting'} as JobState])));
  try{
   const result=await generateRecordings({jobs:list,voices:saved.voices,key:apiKey,signal:abort.signal,update:(id,state)=>{
    setJobs(current=>({...current,[id]:state}));
    if(state.state==='done')setOwn(current=>new Map(current).set(id,{id} as RecordingInfo));
   }});
   setFailed(result.failed);
   setStatus(abort.signal.aborted?t('studio.cancelled',{n:result.done}):result.failed.length?t('studio.partial',{n:result.done,failed:result.failed.length}):t('studio.finished',{n:result.done}));
  }catch(error){setStatus(errorText(lang,error,'studio.error.failed'));}
  finally{busy.current=false;controller.current=null;setRunning(false);await refresh();}
 }
 async function remove(){
  const ids=chosen.filter(entry=>own.has(entry.id)).map(entry=>entry.id);
  if(!ids.length||busy.current)return;
  try{await recordings().remove(ids);setStatus(t('studio.removed',{n:ids.length}));}
  catch{setStatus(t('studio.removeFailed'));}
  await refresh();
 }
 const ownSelected=chosen.filter(entry=>own.has(entry.id)).length;
 const batch=Object.values(jobs);
 const created=batch.filter(job=>job.state==='done').length;
 const failures=batch.filter(job=>job.state==='failed');
 const active=batch.filter(job=>job.state==='working').length;
 const completed=created+failures.length;
 return <div className="flow studio">
  <h3>{t('studio.recordTitle')}</h3>
  <p className="small muted">{t('studio.recordInfo')}</p>
  <label className="field">{t('studio.languages')}<select value={scope} disabled={running} onChange={event=>setScope(event.target.value as Lang|'all')}>
   {langs.map(code=><option key={code} value={code}>{translate(lang,`lang.${code}`)}{configured(saved.voices[code])?'':' · '+t('studio.noVoice')}</option>)}
   <option value="all" disabled={!ready.length}>{t('studio.allLanguages',{n:ready.length})}</option>
  </select></label>
  {visible.length>0&&<label className="setting-check"><input type="checkbox" checked={all} ref={element=>{if(element)element.indeterminate=some&&!all;}} disabled={running} onChange={toggleAll}/>{t('studio.selectAll',{n:visible.length})}</label>}
  {scope==='all'&&!ready.length&&<p className="small muted">{t('studio.noneReady')}</p>}
  <div className="recording-actions">
   {chosen.length>0&&!running&&<p className="small" aria-live="polite">{t('studio.summary',{n:chosen.length,characters:characters.toLocaleString(lang)})} {cost}</p>}
   {chosen.length>0&&blocked&&!running&&<p className="small recording-blocked" role="status">{blocked}</p>}
   <div className="row">
    <button type="button" className="primary" disabled={running||!chosen.length||!!blocked} onClick={()=>void run(chosen.map(entry=>({lang:entry.lang,text:entry.text})))}>{running?t('studio.batchCreating'):t('studio.generate',{n:chosen.length})}</button>
    {running&&<button type="button" className="quiet" disabled={stopping} onClick={()=>{setStopping(true);controller.current?.abort();}}>{t('studio.cancel')}</button>}
    {!running&&failed.length>0&&<button type="button" className="quiet" disabled={!!blocked} onClick={()=>void run(failed)}>{t('studio.retry',{n:failed.length})}</button>}
    {!running&&ownSelected>0&&<button type="button" className="quiet danger" onClick={()=>void remove()}>{t('studio.remove',{n:ownSelected})}</button>}
   </div>
   {(batch.length>0||status)&&<div className="recording-activity">
    {batch.length>0&&<progress aria-label={t('studio.batchProgress')} max={batch.length} value={completed}/>}
    <p role="status" className="small" aria-atomic="true">{running?(stopping?t('studio.batchStopping'):t('studio.batchCounts',{done:created,active,failed:failures.length,total:batch.length})):status}</p>
    {failures.length>0&&failed.length>0&&<p className="small job-failed">{errorText(lang,failures[0].error,'studio.error.failed')}</p>}
   </div>}
  </div>
  {visible.length>0&&<div className="recording-list" role="group" aria-label={t('studio.listLabel')}>
   {groups.map(group=><div key={group.code} className="recording-group" lang={group.code}>
    {groups.length>1&&<h4>{translate(lang,`lang.${group.code}`)}</h4>}
    {group.entries.map(entry=>{
     const job=jobs[entry.id],kind=source(entry.id);
     return <label key={entry.id} className="recording-row" data-job={job?.state}>
      <input type="checkbox" checked={selected.has(entry.id)} disabled={running} onChange={()=>toggle(entry.id)}/>
      <span className="recording-text"><strong>{entry.title}</strong>{entry.detail&&<span className="small muted">{entry.detail.length>110?entry.detail.slice(0,110).trimEnd()+'…':entry.detail}</span>}</span>
      <span className="recording-meta small" lang={lang}>
       <span className={'tag'+(kind==='yours'?' tag-own':'')}>{t(`studio.source.${kind}`)}</span>
       <span className="muted">{t('studio.characters',{n:entry.text.length})}</span>
       {job&&<span className={job.state==='failed'?'job-failed':'muted'}>{job.state==='failed'?errorText(lang,job.error,'studio.error.failed'):t(`studio.state.${job.state}`)}</span>}
      </span>
     </label>;
    })}
   </div>)}
  </div>}
 </div>;
}

// The OpenRouter key check, per-language voices (saved with Settings), and recordings of your own.
export function VoiceStudio({speech,saved,apiKey,savedKey,shared,dirty,onKey,onSpeech}:{speech:SpeechPreferences;saved:SpeechPreferences;apiKey:string;savedKey:string;shared:boolean;dirty:boolean;onKey:(key:string)=>void;onSpeech:(speech:SpeechPreferences)=>void}){
 const {t,lang}=useT();
 const [models,setModels]=useState<SpeechModel[]>();
 const [show,setShow]=useState(false);
 const [testing,setTesting]=useState(false);
 const [result,setResult]=useState('');
 // Public catalog: lists models and voices right away. A failure here is quiet; Test key retries and reports it.
 useEffect(()=>{let live=true;loadSpeechModels().then(found=>{if(live)setModels(current=>current??found);}).catch(()=>{});return ()=>{live=false;};},[]);
 async function test(){
  setTesting(true);setResult(t('settings.testing'));
  try{const found=await testSpeechKey(apiKey);setModels(found.models);setResult(t('studio.keyOk',{ms:found.ms,count:found.models.length}));}
  catch(error){setResult(errorText(lang,error,'settings.connectionFailed'));}
  finally{setTesting(false);}
 }
 return <>
  <div className="flow studio">
   <h3>{t('studio.voicesTitle')}</h3>
   <p className="small muted">{t('studio.voicesInfo')}</p>
   {shared?<p className="small muted">{t('settings.sharedKey')}</p>:<>
    <label className="field">{t('settings.audioKey')}<input type={show?'text':'password'} autoComplete="off" value={apiKey} disabled={testing} onChange={event=>{onKey(event.target.value);setResult('');}}/></label>
   </>}
   <div className="row">
    {!shared&&<><button type="button" className="quiet" onClick={()=>setShow(!show)}>{t(show?'settings.hideAudioKey':'settings.showAudioKey')}</button><button type="button" className="quiet" disabled={testing} onClick={()=>{onKey('');setResult('');}}>{t('settings.clearAudioKey')}</button></>}
    <button type="button" className="quiet" disabled={testing} onClick={()=>void test()}>{t('studio.testKey')}</button>
   </div>
   {result&&<p className="small" role="status">{result}</p>}
   {[lang,...langs.filter(code=>code!==lang)].map(code=><VoiceFields key={code} code={code} voice={speech.voices[code]} models={models} apiKey={apiKey} onChange={voice=>onSpeech({...speech,voices:{...speech.voices,[code]:voice}})}/>)}
   <p className="small muted">{t('settings.modelHelpBefore')}<a href="https://openrouter.ai/collections/text-to-speech-models" target="_blank" rel="noreferrer">{t('settings.modelHelpLink')}</a>{t('settings.modelHelpAfter')}</p>
  </div>
  <RecordingStudio saved={saved} apiKey={savedKey} draftKey={apiKey} dirty={dirty} models={models}/>
 </>;
}
