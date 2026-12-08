import {useState} from 'react';
import {sources} from './data';
import {countries,defaultSettings,type Country,type Credentials,type Remote,type Settings as Preferences,type Store,type SpeechPreferences} from './engine';
import {catalog,names,testProvider} from './providers';
import {importSessions,sync} from './storage';
import {AudioGuide} from './AudioGuide';

export function Settings({data,onSave,onErase,onSync}:{data:Store;onSave:(settings:Preferences)=>Promise<void>;onErase:()=>Promise<void>;onSync:(sessions:Store['sessions'])=>Promise<void>}){
 const [draft,setDraft]=useState(data.settings);
 const [shown,setShown]=useState(false);
 const [showAudioKey,setShowAudioKey]=useState(false);
 const [models,setModels]=useState<Partial<Record<Remote,string[]>>>({});
 const [status,setStatus]=useState('');
 const [connection,setConnection]=useState('');
 const [working,setWorking]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const [phrase,setPhrase]=useState('');
 const remote=draft.provider==='local'?undefined:draft.provider;
 const active=remote?draft.providers[remote]:undefined;
 const dirty=JSON.stringify(draft)!==JSON.stringify(data.settings);
 const update=<K extends keyof Preferences>(key:K,value:Preferences[K])=>{setDraft(current=>({...current,[key]:value}));setStatus('');};
 const updateRemote=(patch:Partial<Credentials>)=>{if(!remote)return;update('providers',{...draft.providers,[remote]:{...draft.providers[remote],...patch}});setConnection('');};
 async function runTest(){
  if(!remote||!active)return;
  setWorking(true);setConnection('Testing connection…');
  try{const result=await testProvider(active);setModels(previous=>({...previous,[remote]:result.models}));setConnection('Connected ✓ · '+result.ms+' ms · '+result.models.length+' models');}
  catch(e){setConnection(e instanceof Error?e.message:'Connection failed.');}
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
   setStatus('Imported '+(sessions.length-data.sessions.length)+' new sessions.');
  }catch(error){setStatus(error instanceof Error?error.message:'Could not import the selected file.');}
  finally{setWorking(false);}
 }
 function audioKey(key:string){
  update('providers',{...draft.providers,openrouter:{...draft.providers.openrouter,key}});
 }
 async function runSync(upload:boolean){
  if(working||dirty)return;
  setWorking(true);setStatus(upload?'Updating encrypted backup…':'Reading encrypted backup…');
  try{await onSync(await sync(data.settings.cloudUrl,phrase,data.sessions,upload));setStatus(upload?'Encrypted backup updated.':'Backup sessions merged.');}
  catch(e){setStatus(e instanceof Error?e.message:'Sync failed. Check the URL and passphrase.');}
  finally{setWorking(false);}
 }
 return <div className="settings-stack">
  <section className="panel flow"><h2>Companion mode</h2><p className="muted">Local mode works offline. An external provider receives the text you submit for reflection. Voice input uses your browser’s speech recognition service.</p>
   <label className="field">Active mode<select value={draft.provider} disabled={working} onChange={e=>{update('provider',e.target.value as Preferences['provider']);setShown(false);setConnection('');}}><option value="local">Built-in Local Mode</option><option value="openrouter">OpenRouter</option><option value="deepseek">DeepSeek</option></select></label>
   {active&&remote&&<>
    <label className="field">{names[remote]} API key<input autoComplete="off" type={shown?'text':'password'} value={active.key} disabled={working} onChange={e=>updateRemote({key:e.target.value})}/></label>
    <div className="row"><button className="quiet" onClick={()=>setShown(!shown)}>{shown?'Hide key':'Show key'}</button><button className="quiet" disabled={working} onClick={()=>updateRemote({key:''})}>Clear key</button><button className="quiet" disabled={working} onClick={runTest}>Test connection</button></div>
    {connection&&<p className="small" role="status">{connection}</p>}
    <label className="field">Choose or search for a model<input list="provider-models" value={active.model} disabled={working} onChange={e=>updateRemote({model:e.target.value})} placeholder="Search or enter a custom model ID"/><datalist id="provider-models">{[...new Set([data.settings.providers[remote].model,...catalog[remote],...(models[remote]??[])])].map(model=><option key={model} value={model}/>)}</datalist></label>
    <details><summary>Advanced base URL</summary><label className="field">HTTPS base URL<input type="url" disabled={working} value={active.base} onChange={e=>updateRemote({base:e.target.value})}/></label><p className="small muted">A custom endpoint must allow browser CORS requests and will receive your provider key. Use a proxy you trust if the provider blocks browser requests.</p><button className="quiet" disabled={working} onClick={()=>updateRemote({base:defaultSettings.providers[remote].base})}>Reset URL</button></details>
   </>}
  </section>
  <section className="panel flow"><h2>Exercise audio</h2><p className="muted">Listen to the built-in exercise instructions. OpenRouter narration uses your key and can incur usage charges.</p>
   <label className="field">Narration method<select value={draft.speech.mode} onChange={event=>update('speech',{...draft.speech,mode:event.target.value as SpeechPreferences['mode']})}>
    <option value="device">Device voice, when available</option><option value="openrouter">OpenRouter narration</option><option value="off">Off</option>
   </select></label>
   {draft.speech.mode==='openrouter'&&<>
    {remote==='openrouter'?<p className="small muted">Uses the OpenRouter API key in Companion mode above.</p>:<>
     <label className="field">OpenRouter API key for audio<input type={showAudioKey?'text':'password'} autoComplete="off" value={draft.providers.openrouter.key} onChange={event=>audioKey(event.target.value)}/></label>
     <div className="row"><button className="quiet" onClick={()=>setShowAudioKey(!showAudioKey)}>{showAudioKey?'Hide audio key':'Show audio key'}</button><button className="quiet" onClick={()=>audioKey('')}>Clear audio key</button></div>
    </>}
    <label className="field">Speech model ID<input value={draft.speech.model} onChange={event=>update('speech',{...draft.speech,model:event.target.value})}/></label>
    <label className="field">Voice ID<input value={draft.speech.voice} onChange={event=>update('speech',{...draft.speech,voice:event.target.value})}/></label>
    <p className="small muted">Choose an <a href="https://openrouter.ai/collections/text-to-speech-models" target="_blank" rel="noreferrer">OpenRouter model</a> that supports MP3 and use a voice it lists.</p>
   </>}
   <AudioGuide config={draft.speech} apiKey={draft.providers.openrouter.key} text="Take a moment to notice how you feel. Move at your own pace." label="Preview voice"/>
  </section>
  <section className="panel flow"><h2>Exercise preferences</h2>
   <label className="field">Country for support resources<select value={draft.country} onChange={e=>update('country',e.target.value as Country)}>{Object.entries(countries).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
   {([['trauma','Prefer short, eyes-open exercises and gentle movement'],['hideScan','Hide body scans and yoga nidra'],['noHolds','Avoid breath holds if panicky or short of breath'],['gentle','Gentle options for pregnancy or heart, lung, or seizure conditions']] as const).map(([key,label])=><label key={key} className="setting-check"><input type="checkbox" checked={draft[key]} onChange={e=>update(key,e.target.checked)}/>{label}</label>)}
   {draft.gentle&&!data.settings.doctorNoticeShown&&<p className="callout" role="status">Check with your doctor if unsure.</p>}
  </section>
  <section className="panel flow"><h2>Your data</h2><p className="muted">Session scores and provider keys are encrypted on this device. Conversation text and exercise notes are kept in the current session. In a browser without secure storage, data stays in memory until you close or reload the page.</p>
   <label className="setting-check"><input type="checkbox" checked={draft.cloud} onChange={e=>{update('cloud',e.target.checked);if(!e.target.checked)setPhrase('');}}/> Enable encrypted cloud sync</label>
   {draft.cloud&&<>
    <p className="muted">Sync session history through your own HTTPS backup endpoint with GET, conditional PUT, and CORS support. Use the same backup URL and passphrase on each device. Provider keys stay on this device.</p>
    <label className="field">Backup URL<input type="url" value={draft.cloudUrl} onChange={e=>update('cloudUrl',e.target.value)}/></label>
    <label className="field">Backup passphrase<input type="password" autoComplete="off" value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
    <div className="row"><button className="quiet" disabled={working||dirty||!draft.cloudUrl} onClick={()=>runSync(true)}>Sync sessions</button><button className="quiet" disabled={working||dirty||!draft.cloudUrl} onClick={()=>runSync(false)}>Restore from backup</button></div>
   </>}
   <div className="row"><button className="quiet" disabled={working} onClick={download}>Export local data (JSON)</button><button className="quiet danger" disabled={working} onClick={()=>setConfirm(true)}>Erase all local data</button></div>
   <label className="field">Import session history (JSON)<input type="file" accept=".json,application/json" disabled={working} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void restore(file);}}/></label>
   {confirm&&<div className="callout"><p>Erase this device’s sessions and preferences? Your exported files and any cloud backup stay where you saved them.</p><div className="row"><button className="quiet" onClick={()=>setConfirm(false)}>Cancel</button><button className="quiet danger" onClick={async()=>{try{await onErase();setDraft(structuredClone(defaultSettings));setModels({});setConfirm(false);setPhrase('');setConnection('');setStatus('Local data erased.');}catch{setStatus('Local data could not be erased.');}}}>Erase local data</button></div></div>}
   <details><summary>Evidence &amp; sources</summary><p className="small muted">Strong indicates evidence from randomized-trial meta-analyses. Moderate indicates multiple trials or a synthesis with caveats. Emerging indicates early or indirect evidence.</p><ol className="source-list">{sources.map(source=><li key={source}>{source}</li>)}</ol></details>
  </section>
  <div className="save-strip"><div role="status">{status||(dirty?'Unsaved changes':'Your preferences are up to date.')}</div><button className="primary" disabled={!dirty||working} onClick={async()=>{const next={...draft,doctorNoticeShown:draft.doctorNoticeShown||draft.gentle};try{await onSave(next);setDraft(next);setStatus('Settings saved.');}catch{setStatus('Settings could not be saved in this browser.');}}}>Save settings</button></div>
 </div>;
}
