import {useEffect,useState} from 'react';
import {sources} from './data';
import {countries,defaultSettings,type Country,type Credentials,type Remote,type Settings as Preferences,type Store,type SpeechPreferences} from './engine';
import {catalog,names,publicModels,testModel,testProvider} from './providers';
import {importSessions,sync} from './storage';
import {AudioGuide} from './AudioGuide';
import {VoiceStudio} from './VoiceStudio';
import {errorText,langs,speechLocale,translate,useT,type Lang} from './i18n';

export function Settings({data,onSave,onErase,onSync,onLanguage}:{data:Store;onSave:(settings:Preferences)=>Promise<void>;onErase:()=>Promise<void>;onSync:(sessions:Store['sessions'])=>Promise<void>;onLanguage?:(language:Lang)=>Promise<void>}){
 const {t,lang}=useT();
 const [draft,setDraft]=useState(data.settings);
 const [shown,setShown]=useState(false);
 const [modelCheck,setModelCheck]=useState('');
 const [customModel,setCustomModel]=useState(false);
 const [epoch,setEpoch]=useState(0);
 const [models,setModels]=useState<Partial<Record<Remote,string[]>>>({});
 const [status,setStatus]=useState('');
 const [connection,setConnection]=useState('');
 const [working,setWorking]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const [phrase,setPhrase]=useState('');
 const language=data.settings.language;
 useEffect(()=>{setDraft(current=>({...current,language}));},[language]);
 const remote=draft.provider==='local'?undefined:draft.provider;
 const active=remote?draft.providers[remote]:undefined;
 const dirty=JSON.stringify(draft)!==JSON.stringify(data.settings);
 const listed=remote==='openrouter'&&!!models.openrouter;
 useEffect(()=>{
  if(remote!=='openrouter'||listed||!active)return;
  let live=true;
  publicModels(active.base).then(found=>{if(live)setModels(previous=>previous.openrouter?previous:{...previous,openrouter:found});}).catch(()=>{});
  return ()=>{live=false;};
 },[remote,listed,active?.base]);
 const update=<K extends keyof Preferences>(key:K,value:Preferences[K])=>{setDraft(current=>({...current,[key]:value}));setStatus('');};
 const updateRemote=(patch:Partial<Credentials>)=>{if(!remote)return;update('providers',{...draft.providers,[remote]:{...draft.providers[remote],...patch}});setConnection('');setModelCheck('');};
 async function runTest(){
  if(!remote||!active)return;
  setWorking(true);setConnection(t('settings.testing'));
  try{const result=await testProvider(active);setModels(previous=>({...previous,[remote]:[...result.models].sort((a,b)=>a.localeCompare(b))}));setCustomModel(false);setConnection(t('settings.connected',{ms:result.ms,count:result.models.length}));}
  catch(e){setConnection(errorText(lang,e,'settings.connectionFailed'));}
  finally{setWorking(false);}
 }
 async function runModelTest(){
  if(!remote||!active)return;
  setWorking(true);setModelCheck(t('settings.modelTesting'));
  try{const result=await testModel(active);setModelCheck(t('settings.modelOk',{ms:result.ms,model:result.model}));}
  catch(e){setModelCheck(errorText(lang,e,'settings.modelFailed'));}
  finally{setWorking(false);}
 }
 function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,sessions:data.sessions,settings:{country:data.settings.country,trauma:data.settings.trauma,hideScan:data.settings.hideScan,noHolds:data.settings.noHolds,gentle:data.settings.gentle}},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='bobmood-local-data.json';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 async function restore(file:File|undefined){
  if(!file)return;
  setWorking(true);
  try{
   const sessions=await importSessions(file,data.sessions);
   await onSync(sessions);
   setStatus(t('settings.imported',{n:sessions.length-data.sessions.length}));
  }catch(error){setStatus(errorText(lang,error,'settings.importFailed'));}
  finally{setWorking(false);}
 }
 function audioKey(key:string){
  update('providers',{...draft.providers,openrouter:{...draft.providers.openrouter,key}});
 }
 async function runSync(upload:boolean){
  if(working||dirty)return;
  setWorking(true);setStatus(t(upload?'settings.uploading':'settings.reading'));
  try{await onSync(await sync(data.settings.cloudUrl,phrase,data.sessions,upload));setStatus(t(upload?'settings.uploaded':'settings.merged'));}
  catch(e){setStatus(errorText(lang,e,'settings.syncFailed'));}
  finally{setWorking(false);}
 }
 return <div className="settings-stack">
  <section className="panel flow"><h2>{t('settings.language')}</h2><p className="muted">{t('settings.languageInfo')}</p>
   <label className="field">{t('settings.language')}<select value={language} onChange={e=>void onLanguage?.(e.target.value as Lang)}>{langs.map(code=><option key={code} value={code} lang={code}>{translate(code,`lang.${code}`)}</option>)}</select></label>
  </section>
  <section className="panel flow"><h2>{t('settings.companion')}</h2><p className="muted">{t('settings.companionInfo')}</p>
   <label className="field">{t('settings.activeMode')}<select value={draft.provider} disabled={working} onChange={e=>{update('provider',e.target.value as Preferences['provider']);setShown(false);setConnection('');setModelCheck('');setCustomModel(false);}}><option value="local">{t('settings.localOption')}</option><option value="openrouter">OpenRouter</option><option value="deepseek">DeepSeek</option></select></label>
   {active&&remote&&<>
    <label className="field">{t('settings.apiKey',{provider:names[remote]})}<input autoComplete="off" type={shown?'text':'password'} value={active.key} disabled={working} onChange={e=>updateRemote({key:e.target.value})}/></label>
    <div className="row"><button className="quiet" onClick={()=>setShown(!shown)}>{t(shown?'settings.hideKey':'settings.showKey')}</button><button className="quiet" disabled={working} onClick={()=>updateRemote({key:''})}>{t('settings.clearKey')}</button><button className="quiet" disabled={working} onClick={runTest}>{t('settings.test')}</button></div>
    {connection&&<p className="small" role="status">{connection}</p>}
    {models[remote]?.length&&!customModel?<label className="field">{t('settings.model')}<select value={active.model} disabled={working} onChange={e=>{if(e.target.value==='\u0000custom'){setCustomModel(true);return;}updateRemote({model:e.target.value});}}>
     {!active.model&&<option value="">{t('studio.chooseModel')}</option>}
     {active.model&&!models[remote]!.includes(active.model)&&<option value={active.model}>{t('studio.notListed',{id:active.model})}</option>}
     {models[remote]!.map(model=><option key={model} value={model}>{model}</option>)}
     <option value={'\u0000custom'}>{t('settings.customModel')}</option>
    </select></label>
    :<>
     <label className="field">{t('settings.model')}<input list="provider-models" value={active.model} disabled={working} onChange={e=>updateRemote({model:e.target.value})} placeholder={t('settings.modelPlaceholder')}/><datalist id="provider-models">{[...new Set([data.settings.providers[remote].model,...catalog[remote],...(models[remote]??[])])].map(model=><option key={model} value={model}/>)}</datalist></label>
     {customModel&&<button className="text-button" onClick={()=>setCustomModel(false)}>{t('settings.modelList',{count:models[remote]?.length??0})}</button>}
    </>}
    <div className="row"><button className="quiet" disabled={working||!active.key.trim()||!active.model.trim()} onClick={runModelTest}>{t('settings.testModel')}</button></div>
    {modelCheck&&<p className="small" role="status">{modelCheck}</p>}
    <details><summary>{t('settings.advanced')}</summary><label className="field">{t('settings.baseUrl')}<input type="url" disabled={working} value={active.base} onChange={e=>updateRemote({base:e.target.value})}/></label><p className="small muted">{t('settings.baseInfo')}</p><button className="quiet" disabled={working} onClick={()=>updateRemote({base:defaultSettings.providers[remote].base})}>{t('settings.resetUrl')}</button></details>
   </>}
  </section>
  <section className="panel flow"><h2>{t('settings.audio')}</h2><p className="muted">{t('settings.audioInfo')}</p>
   <label className="field">{t('settings.narration')}<select value={draft.speech.mode} onChange={event=>update('speech',{...draft.speech,mode:event.target.value as SpeechPreferences['mode']})}>
    <option value="builtin">{t('settings.narrationBuiltin')}</option><option value="device">{t('settings.narrationDevice')}</option><option value="openrouter">{t('settings.narrationOpenrouter')}</option><option value="off">{t('settings.narrationOff')}</option>
   </select></label>
   {draft.speech.mode==='builtin'&&<p className="small muted">{t('settings.builtinInfo')}</p>}
   {draft.speech.mode==='openrouter'&&<p className="small muted">{t('settings.liveInfo')}</p>}
   <AudioGuide lang={language} config={draft.speech} apiKey={draft.providers.openrouter.key} locale={speechLocale(language,draft.country)} text={t('settings.previewText')} label={t('settings.preview')}/>
   <VoiceStudio key={epoch} speech={draft.speech} saved={data.settings.speech} apiKey={draft.providers.openrouter.key} savedKey={data.settings.providers.openrouter.key} shared={remote==='openrouter'} dirty={dirty} onKey={audioKey} onSpeech={speech=>update('speech',speech)}/>
  </section>
  <section className="panel flow"><h2>{t('settings.prefs')}</h2>
   <label className="field">{t('settings.country')}<select value={draft.country} onChange={e=>update('country',e.target.value as Country)}>{countries.map(key=><option value={key} key={key}>{t(`country.${key}`)}</option>)}</select></label>
   {(['trauma','hideScan','noHolds','gentle'] as const).map(key=><label key={key} className="setting-check"><input type="checkbox" checked={draft[key]} onChange={e=>update(key,e.target.checked)}/>{t(`settings.${key}`)}</label>)}
   {draft.gentle&&!data.settings.doctorNoticeShown&&<p className="callout" role="status">{t('settings.doctor')}</p>}
  </section>
  <section className="panel flow"><h2>{t('settings.data')}</h2><p className="muted">{t('settings.dataInfo')}</p>
   <label className="setting-check"><input type="checkbox" checked={draft.cloud} onChange={e=>{update('cloud',e.target.checked);if(!e.target.checked)setPhrase('');}}/> {t('settings.cloud')}</label>
   {draft.cloud&&<>
    <p className="muted">{t('settings.cloudInfo')}</p>
    <label className="field">{t('settings.backupUrl')}<input type="url" value={draft.cloudUrl} onChange={e=>update('cloudUrl',e.target.value)}/></label>
    <label className="field">{t('settings.passphrase')}<input type="password" autoComplete="off" value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
    <div className="row"><button className="quiet" disabled={working||dirty||!draft.cloudUrl} onClick={()=>runSync(true)}>{t('settings.sync')}</button><button className="quiet" disabled={working||dirty||!draft.cloudUrl} onClick={()=>runSync(false)}>{t('settings.restore')}</button></div>
   </>}
   <div className="row"><button className="quiet" disabled={working} onClick={download}>{t('settings.export')}</button><button className="quiet danger" disabled={working} onClick={()=>setConfirm(true)}>{t('settings.erase')}</button></div>
   <label className="field">{t('settings.import')}<input type="file" accept=".json,application/json" disabled={working} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void restore(file);}}/></label>
   {confirm&&<div className="callout"><p>{t('settings.eraseConfirm')}</p><div className="row"><button className="quiet" onClick={()=>setConfirm(false)}>{t('common.cancel')}</button><button className="quiet danger" onClick={async()=>{try{await onErase();setDraft(structuredClone(defaultSettings));setModels({});setModelCheck('');setEpoch(epoch+1);setConfirm(false);setPhrase('');setConnection('');setStatus(t('settings.erased'));}catch{setStatus(t('settings.eraseFailed'));}}}>{t('settings.eraseNow')}</button></div></div>}
   <details><summary>{t('settings.sources')}</summary><p className="small muted">{t('settings.sourcesInfo')}</p><ol className="source-list">{sources.map(source=><li key={source}>{source}</li>)}</ol></details>
  </section>
  <div className="save-strip"><div role="status">{status||t(dirty?'settings.unsaved':'settings.upToDate')}</div><button className="primary" disabled={!dirty||working} onClick={async()=>{const next={...draft,doctorNoticeShown:draft.doctorNoticeShown||draft.gentle};try{await onSave(next);setDraft(next);setStatus(t('settings.saved'));}catch{setStatus(t('settings.saveFailed'));}}}>{t('settings.save')}</button></div>
 </div>;
}
