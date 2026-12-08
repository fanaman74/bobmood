import {StrictMode,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {exercises,fallback,moods,zoneLabels,type ExerciseId,type Mood,type Option,type Zone} from './data';
import {benefit,countries,crisis,defaultSettings,emergency,gpCheck,helpLinks,id,rank,safeExercise,weekly,type Country,type Session,type Settings as Preferences,type Store} from './engine';
import {names,reflect} from './providers';
import {erase,read,save} from './storage';
import {Player} from './Player';
import {Settings} from './Settings';
import {MeadowHero} from './MeadowHero';
import './styles.css';

type Stage='open'|'name'|'body'|'score'|'options'|'talk'|'exercise'|'checkout'|'done'|'crisis';
type Page='Check-in'|'Exercises'|'History'|'Settings';
type Speech={lang:string;onresult:((event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:((event:unknown)=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void};
type IconName='check'|'grid'|'history'|'settings'|'leaf'|'mic'|'lock'|'life'|'wave'|'spark'|'circle'|'chevron';
const shape:Record<IconName,ReactNode>={
 check:<><circle cx="12" cy="12" r="8"/><path d="m8 12 3 3 5-6"/></>,
 grid:<><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
 history:<><path d="M4 13a8 8 0 1 0 2-6L4 9m0-5v5h5m3-2v5l3 2"/></>,
 settings:<><circle cx="12" cy="12" r="3"/><path d="m10 3-.8 2.4-2 .9-2.4-.7-2 3.5 1.8 1.7v2.4l-1.8 1.7 2 3.5 2.4-.7 2 .9.8 2.4h4l.8-2.4 2-.9 2.4.7 2-3.5-1.8-1.7v-2.4l1.8-1.7-2-3.5-2.4.7-2-.9L14 3z"/></>,
 leaf:<><path d="M5 18C3 9 11 5 19 5c0 8-3 15-12 14m-1 1 8-8"/></>,
 mic:<><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11a6 6 0 0 0 12 0m-6 6v4m-3 0h6"/></>,
 lock:<><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2"/></>,
 life:<><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="m6 6 3.5 3.5m5 5L18 18m0-12-3.5 3.5m-5 5L6 18"/></>,
 wave:<path d="M3 13q3-8 6 0t6 0 6 0"/>,
 spark:<path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10z"/>,
 circle:<><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></>,
 chevron:<path d="m9 6 6 6-6 6"/>
};
function Icon({name,size=20}:{name:IconName;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{shape[name]}</svg>;}
const navigation:Record<Page,IconName>={'Check-in':'check',Exercises:'grid',History:'history',Settings:'settings'};
const zoneCopy:Record<Zone,[string,string,IconName]>={wired:['Wired','On edge','wave'],lively:['Lively','Excited or happy','spark'],heavy:['Heavy','Low or drained','circle'],calm:['Calm','Steady or content','leaf']};
const titleText:Record<Page,[string,string]>={'Check-in':['A moment for yourself','Check in with how you feel and find a small next step.'],Exercises:['Exercise library','Find a practice that feels right for this moment.'],History:['Your history','See how your check-ins have changed and what has helped.'],Settings:['Settings','Choose how BobMood works and what stays on this device.']};
const groups:Record<Zone,string>={wired:'Wired moods',heavy:'Heavy moods',lively:'Lively moods',calm:'Calm moods'};
const libraryMood={...fallback('steady'),avoid:[]};
function matchingMood(text:string){const normalized=text.toLowerCase();return moods.flatMap(m=>m.phrases.map(phrase=>({m,phrase}))).sort((a,b)=>b.phrase.length-a.phrase.length).find(({phrase})=>(' '+normalized.replace(/[^\p{L}\p{N}'’ -]/gu,' ')+' ').includes(' '+phrase+' '))?.m;}

function Score({selected,onChange}:{selected:number|null;onChange:(n:number)=>void}){
 return <><div className="score" role="group" aria-label="Intensity, from 0 to 10">{Array.from({length:11},(_,n)=><button className={n===selected?'selected':''} type="button" aria-pressed={n===selected} key={n} onClick={()=>onChange(n)}>{n}</button>)}</div><div className="between small muted"><span>0 · Barely there</span><span>10 · Very strong</span></div></>;
}
function Insight({sessions,open}:{sessions:Session[];open:()=>void}){
 const {recent,best}=weekly(sessions);
 return <section className="insight"><div className="icon-tile"><Icon name="history" size={18}/></div><div><h2>This week</h2><p>{best?best+' helped most in your check-ins.':recent.length?recent.length+' completed '+(recent.length===1?'check-in':'check-ins')+' over the last 7 days.':'Your check-ins will appear here as you go.'}</p><button className="text-button" onClick={open}>View history</button></div></section>;
}
function MoodMap({active,choose,disabled}:{active:Zone|undefined;choose:(zone:Zone)=>void;disabled:boolean}){
 return <section className="panel map"><h2>Mood map</h2><p className="muted">Where are you in this moment?</p>
  <div className="map-plot"><span className="axis axis-top">More energy</span><div className="quadrants">{(['wired','lively','heavy','calm'] as Zone[]).map(zone=><button type="button" className={'zone '+zone+(active===zone?' zone-active':'')} aria-pressed={active===zone} disabled={disabled} onClick={()=>choose(zone)} key={zone}><Icon name={zoneCopy[zone][2]}/><strong>{zoneCopy[zone][0]}</strong><span>{zoneCopy[zone][1]}</span></button>)}</div><span className="axis axis-bottom">Less energy</span><div className="axis axis-valence"><span>Unpleasant</span><span>Pleasant</span></div></div>
 </section>;
}
function CrisisCard({initialCountry,close}:{initialCountry:Country;close:()=>void}){
 const [country,setCountry]=useState(initialCountry);
 return <section className="panel flow crisis" role="alert">
  <h2>Get immediate support</h2><p>I’m glad you reached out, and you deserve support from someone who can help right now.</p>
  <label className="field">Where are you?<select value={country} onChange={e=>setCountry(e.target.value as Country)}>{Object.entries(countries).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  {emergency[country]?<a className="primary support-link" href={'tel:'+emergency[country]}>Immediate danger · Call {emergency[country]}</a>:<p>If you or anyone else is in immediate danger, call your local emergency services now.</p>}
  {country==='BE'&&<a className="quiet support-link" href="tel:1813?oai_link_source=model_response_hotline">Zelfmoordlijn (Dutch) · 1813</a>}
  {country==='BE'&&<div className="row"><a href="https://www.preventionsuicide.be/" target="_blank" rel="noreferrer">French-language support</a><a href="https://www.chsbelgium.org/helpline/" target="_blank" rel="noreferrer">English-language support</a></div>}
  <a className="quiet support-link" href={helpLinks[country]} target="_blank" rel="noreferrer">Find crisis support in {country==='INTL'?'your country':countries[country]}</a>
  <button className="text-button" onClick={close}>Return to check-in</button>
 </section>;
}
export function App(){
 const [store,setStore]=useState<Store>({settings:structuredClone(defaultSettings),sessions:[]});
 const [ready,setReady]=useState(false);
 const [storageStatus,setStorageStatus]=useState('');
 const [page,setPage]=useState<Page>('Check-in');
 const [stage,setStage]=useState<Stage>('open');
 const [mood,setMood]=useState<Mood>();
 const [filter,setFilter]=useState<Zone>();
 const [entry,setEntry]=useState('');
 const [name,setName]=useState('');
 const [reflection,setReflection]=useState('');
 const [activation,setActivation]=useState('');
 const [score,setScore]=useState<number|null>(null);
 const [after,setAfter]=useState<number|null>(null);
 const [options,setOptions]=useState<Option[]>([]);
 const [chosen,setChosen]=useState<Option>();
 const [library,setLibrary]=useState<ExerciseId>();
 const [capturing,setCapturing]=useState(false);
 const [voiceStatus,setVoiceStatus]=useState('');
 const [providerStatus,setProviderStatus]=useState('');
 const [submitting,setSubmitting]=useState(false);
 const [result,setResult]=useState<number>();
 const [gp,setGp]=useState(false);
 const [checkouts,setCheckouts]=useState(0);
 const [turns,setTurns]=useState(0);
 const generation=useRef(0);
 const speech=useRef<Speech|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const phasePanel=useRef<HTMLDivElement>(null);
 const initialPhase=useRef(true);
 const [topic,setTopic]=useState('All exercises');
 const speechWindow=window as Window&{SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech};
 const Recognizer=speechWindow.SpeechRecognition??speechWindow.webkitSpeechRecognition;
 useEffect(()=>{let mounted=true;read().then(v=>{if(mounted)setStore(v);}).catch(()=>{if(mounted)setStorageStatus('BobMood could not read local storage on this device.');}).finally(()=>{if(mounted)setReady(true);});return()=>{mounted=false;};},[]);
 useEffect(()=>{if(initialPhase.current){initialPhase.current=false;return;}if(stage!=='open'||page!=='Check-in') {const element=phasePanel.current?.querySelector<HTMLElement>('h2')??heading.current;if(element){element.tabIndex=-1;element.focus();}}},[stage,page]);
 useEffect(()=>()=>{speech.current?.stop();},[]);
 async function persist(value:Store){await save(value);setStore(value);setStorageStatus('');}
 function stopVoice(){speech.current?.stop();setCapturing(false);}
 function reset(){
  generation.current++;stopVoice();setStage('open');setMood(undefined);setFilter(undefined);setEntry('');setName('');setReflection('');setActivation('');setScore(null);setAfter(null);setOptions([]);setChosen(undefined);setLibrary(undefined);setResult(undefined);setGp(false);setTurns(0);setCheckouts(0);setSubmitting(false);setProviderStatus('');setVoiceStatus('');
 }
 function navigate(next:Page){if(stage==='crisis')return;if(next!==page){reset();setPage(next);}}
 function triggerCrisis(){reset();setPage('Check-in');setStage('crisis');}
 function selectMood(m:Mood){generation.current++;stopVoice();setSubmitting(false);setMood(m);setName(m.title);setReflection('You’re noticing that you feel '+m.title.toLowerCase()+'.');setStage('name');}
 function chooseZone(zone:Zone){setFilter(current=>current===zone?undefined:zone);}
 async function listen(event:FormEvent,ongoing=false){
  event.preventDefault();
  const message=entry.trim();
  if(!message)return;
  if(crisis(message)){triggerCrisis();return;}
  if(submitting)return;
  stopVoice();
  const selected=matchingMood(message);
  const currentMood=selected??mood;
  if(selected)setMood(selected);
  setEntry('');
  const quote=message.replace(/\s+/g,' ').slice(0,100);
  const local=ongoing?'I hear that “'+quote+'” is still on your mind.':'What I’m hearing is “'+quote+'”.';
  setReflection(local);
  setProviderStatus('');
  if(!ongoing)setStage('name');
  if(ongoing){
   const count=turns+1;setTurns(count);
   if(count>=3&&currentMood?.zone==='wired'){setStage('options');return;}
  }
  const provider=store.settings.provider;
  if(provider==='local')return;
  const config=store.settings.providers[provider];
  if(!config.key||!config.model){setProviderStatus('Using local mode until a provider key and model are saved.');return;}
  const token=++generation.current;
  setSubmitting(true);
  try{const response=await reflect(config,message);if(generation.current===token&&response)setReflection(response);}
  catch{if(generation.current===token)setProviderStatus('Provider unavailable. Continuing in local mode.');}
  finally{if(generation.current===token)setSubmitting(false);}
 }
 function voice(){
  if(!Recognizer)return;
  if(capturing){stopVoice();return;}
  const recognition=new Recognizer();
  speech.current=recognition;
  recognition.lang=({BE:'en-BE',NL:'nl-NL',FR:'fr-FR',UK:'en-GB',US:'en-US',INTL:'en-US'})[store.settings.country];
  recognition.onresult=event=>{const message=Array.from(event.results).map(r=>r[0].transcript).join(' ');if(crisis(message))triggerCrisis();else setEntry(current=>[current,message].filter(Boolean).join(' ').slice(0,2000));};
  recognition.onerror=()=>{setVoiceStatus('Voice input is unavailable. You can type instead.');setCapturing(false);};
  recognition.onend=()=>setCapturing(false);
  try{recognition.start();setCapturing(true);setVoiceStatus('Listening…');}
  catch{setVoiceStatus('Voice input could not start.');}
 }
 function nameMood(event:FormEvent){
  event.preventDefault();
  if(crisis(name)){triggerCrisis();return;}
  if(!mood&&name)setMood(matchingMood(name));setStage('body');
 }
 function place(value:string){
  setActivation(value);
  setStage('score');
 }
 function offer(){
  if(score===null)return;
  const routed=mood??fallback(activation||'steady');
  const recommended=rank(routed,store.settings,store.sessions);
  setMood(routed);setOptions(recommended);setStage('options');
 }
 async function checkout(){
  if(!mood||!chosen||score===null||after===null||!ready||submitting)return;
  const delta=benefit(mood.zone,score,after);
  const date=new Date();
  const session:Session={id:id(),moodId:mood.id,quadrant:mood.zone,optionsOffered:options.map(option=>option.id),optionChosen:chosen.id,optionTitle:chosen.title,beforeScore:score,afterScore:after,benefit:delta,finished:true,timestamp:date.toISOString(),timeOfDay:date.getHours()<12?'morning':date.getHours()<18?'afternoon':'evening'};
  const sessions=[...store.sessions,session];
  const showGp=!store.settings.gpSuggestionShown&&gpCheck(sessions);
  const next={settings:{...store.settings,gpSuggestionShown:store.settings.gpSuggestionShown||showGp},sessions};
  setSubmitting(true);
  try{await persist(next);}catch{setStore(next);setStorageStatus('This check-in could only be saved for the current browser session.');}
  finally{setSubmitting(false);}
  setGp(showGp);setResult(delta);setCheckouts(checkouts+1);setStage('done');
 }
 const canMap=stage==='open';
 const showMeadow=page==='Check-in'&&stage==='open';
 const voiceButton=Recognizer&&<button type="button" className="quiet voice" aria-label={capturing?'Stop dictation':'Dictate with your microphone'} title={capturing?'Stop dictation':'Dictate with your microphone'} onClick={voice}><Icon name="mic" size={19}/>{capturing?'Stop dictation':'Use voice'}</button>;
 const compose=(ongoing=false)=><form className="compose" onSubmit={event=>void listen(event,ongoing)}>
  <label className="sr-only" htmlFor="feeling">{ongoing?'What else is on your mind?':'What’s going on for you right now?'}</label>
  <textarea id="feeling" value={entry} onChange={e=>setEntry(e.target.value)} placeholder={ongoing?'Take your time…':'You can start with a few words…'} rows={3} maxLength={2000}/>
  <div className="between compose-actions">{voiceButton||<span/>}<button className="primary" disabled={!entry.trim()||submitting} type="submit">Continue</button></div>
  {voiceStatus&&<div className="small muted" role="status">{capturing?'Listening…':voiceStatus==='Listening…'?'':voiceStatus}</div>}
 </form>;
 const progress=stage==='open'?0:stage==='name'?1:stage==='body'||stage==='score'?2:stage==='options'||stage==='talk'?3:4;
 function pick(option:Option){setChosen(option);setAfter(null);setStage('exercise');}
 function renderCheck(){
  switch(stage){
   case 'crisis':return <CrisisCard initialCountry={store.settings.country} close={reset}/>;
   case 'open':return <section className="panel check-panel">
    <div className="check-title"><div className="icon-tile"><Icon name="leaf"/></div><div><h2>How are you feeling?</h2><p className="muted">Write what’s on your mind, or choose a mood below.</p></div></div>
    {compose()}
    <section className="mood-picker" aria-label="Mood choices"><div className="between"><h3>{filter?groups[filter]:'Choose a mood'}</h3>{filter&&<button className="text-button" onClick={()=>setFilter(undefined)}>Show every mood</button>}</div>
    <div className="mood-list">{moods.filter(m=>!filter||filter===m.zone).map(m=><button title={m.example} onClick={()=>selectMood(m)} className={'mood-chip '+m.zone} key={m.id}><span aria-hidden="true"/>{m.title}</button>)}<button className="mood-chip other" onClick={()=>{setReflection('Finding the right words can take time.');setStage('name');}}>Mixed or unsure</button></div>
    </section>
   </section>;
   case 'name':return <section className="panel flow"><p className="reflection" aria-live="polite">{reflection}</p><h2>What’s one word for the feeling?</h2><form className="flow compact" onSubmit={nameMood}><label className="sr-only" htmlFor="feelword">One word for the feeling</label><input id="feelword" value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder="A word that feels close"/><div className="row"><button className="primary" type="submit">Continue</button><button className="quiet" type="button" onClick={()=>{if(crisis(name))triggerCrisis();else setStage('body');}}>Skip the name</button></div></form></section>;
   case 'body':return <section className="panel flow"><h2>How does your body feel right now?</h2><div className="body-options">{[['wired','More wired','On edge, restless, or keyed up'],['heavy','More heavy','Flat, tired, or weighed down'],['steady','Somewhere in between','Steady, mixed, or unsure']].map(([value,label,detail])=><button key={value} onClick={()=>place(value)}><strong>{label}</strong><span>{detail}</span></button>)}</div></section>;
   case 'score':return <section className="panel flow"><h2>How strong is it?</h2><p className="muted">Pick a number from 0 to 10.</p><Score selected={score} onChange={setScore}/><button className="primary" disabled={score===null} onClick={offer}>See my options</button></section>;
   case 'options':return <section className="panel flow"><div className="between"><span className={'tag '+mood?.zone}>{mood&&zoneLabels[mood.zone]}</span><span className="small muted">Starting score {score}/10</span></div><h2>Would one of these help?</h2><div className="option-list">{options.map((option,i)=><button key={option.id} className={'option '+(!i?'recommended':'')} onClick={()=>pick(option)}><span className="icon-tile"><Icon name={i===0?'leaf':i===1?'wave':'circle'}/></span><span><span className="small muted">{option.slot} · {option.lengthLabel}</span><strong>{option.title}</strong></span><Icon name="chevron" size={17}/></button>)}</div><button className="text-button" onClick={()=>{setTurns(0);setStage('talk');}}>Just let me talk</button></section>;
   case 'talk':return <section className="panel flow"><h2>Take your time</h2><p className="reflection" aria-live="polite">{turns?reflection:'What would you like to say about it?'}</p>{compose(true)}<button className="quiet" onClick={()=>{generation.current++;setSubmitting(false);stopVoice();setStage('options');}}>Return to my options</button></section>;
   case 'exercise':return chosen&&mood?<Player key={chosen.id} option={chosen} mood={mood} settings={store.settings} onFinish={()=>setStage('checkout')} onStop={()=>setStage('options')} onCrisis={triggerCrisis}/>:null;
   case 'checkout':return <section className="panel flow"><h2>Same 0–10 scale. Where are you now?</h2><p className="muted">You started at {score}/10.</p><Score selected={after} onChange={setAfter}/><button className="primary" disabled={after===null||submitting||!ready} onClick={()=>void checkout()}>Save check-in</button></section>;
   case 'done':return <section className="panel flow"><div className="icon-tile"><Icon name="check"/></div><h2>Check-in complete</h2><p>You went from {score}/10 to {after}/10.</p>
    {gp&&<p className="callout">You’ve checked in with low moods on several days lately. If it’s been hard to shift, would talking to your GP or a psychologist feel possible?</p>}
    {store.sessions.length>0&&store.sessions.length%4===0&&<p className="callout">Who else in your life could you talk to about how you’ve been feeling?</p>}
    {result!==undefined&&result<2&&checkouts<3&&<><p>Would you like to try another option?</p><div className="row">{options.filter(o=>o.id!==chosen?.id&&!store.sessions.slice(-checkouts).some(s=>s.optionChosen===o.id)).map(o=><button key={o.id} className="quiet" onClick={()=>{setScore(after);pick(o);}}>{o.title}</button>)}</div></>}
    <button className="primary" onClick={reset}>Start a new check-in</button></section>;
  }
 }
 const exerciseIds=(Object.keys(exercises) as ExerciseId[]).filter(key=>safeExercise(key,libraryMood,store.settings));
 const libraryOptions=exerciseIds.filter(key=>topic==='All exercises'||(topic==='Breathing'?['E1','E2','E3'].includes(key):topic==='Movement'?['E6','E11','E15'].includes(key):!['E1','E2','E3','E6','E11','E15'].includes(key)));
 const recent=weekly(store.sessions).recent;
 return <div className={'shell '+(mood?.sleep&&stage!=='crisis'?'night':'')}>
  <a className="skip" href="#main">Skip to content</a>
  <header className="header"><div className="header-inner">
   <button className="brand" onClick={()=>navigate('Check-in')} aria-label="BobMood check-in"><img src="/assets/icon.svg" width="39" height="39" alt=""/><span>BobMood</span></button>
   <nav aria-label="Main navigation">{(Object.keys(navigation) as Page[]).map(label=><button disabled={stage==='crisis'} aria-current={page===label?'page':undefined} className={page===label?'current':''} key={label} onClick={()=>{if(label===page&&showMeadow){const main=document.getElementById("main");main?.focus({preventScroll:true});main?.scrollIntoView();}else navigate(label);}}><Icon name={navigation[label]} size={18}/><span>{label}</span></button>)}</nav>
   <span className="mode"><span aria-hidden="true"/>{names[store.settings.provider]}{store.settings.provider!=='local'&&<span className="model-name"> · {store.settings.providers[store.settings.provider].model}</span>}</span>
  </div></header>
  {showMeadow&&<MeadowHero heading={heading}/>}
  <main id="main" tabIndex={-1} className={showMeadow?"container meadow-home":"container"}>
   {!showMeadow&&<div className="welcome"><h1 tabIndex={-1} ref={heading}>{stage==='crisis'?'Support right now':titleText[page][0]}</h1>{stage!=='crisis'&&<p>{titleText[page][1]}</p>}</div>}
   {storageStatus&&stage!=='crisis'&&<p className="callout" role="status">{storageStatus}</p>}
   {page==='Check-in'&&<div className={stage==='crisis'?'single-column':'workspace'}>
    <div ref={phasePanel}>
     {stage!=='crisis'&&stage!=='open'&&stage!=='done'&&<div className="progress"><button className="text-button" onClick={reset}>Start over</button><span className="small muted">Step {Math.min(progress+1,5)} of 5</span></div>}
     {renderCheck()}
     {providerStatus&&stage!=='crisis'&&<p className="small muted" role="status">{providerStatus}</p>}
    </div>
    {stage!=='crisis'&&<aside aria-label="Check-in context"><MoodMap disabled={!canMap} active={filter??mood?.zone} choose={chooseZone}/><Insight sessions={store.sessions} open={()=>navigate('History')}/></aside>}
   </div>}
   {page==='Exercises'&&(library?<div className="single-column" ref={phasePanel}><Player key={library} option={{id:library,slot:'Quick',title:exercises[library][0],exerciseIds:[library],lengthLabel:exercises[library][1]}} mood={libraryMood} settings={store.settings} onCrisis={triggerCrisis} onFinish={()=>setLibrary(undefined)} onStop={()=>setLibrary(undefined)}/></div>:<section className="panel flow"><div className="choice-row" aria-label="Exercise categories">{['All exercises','Breathing','Movement','Reflection'].map(item=><button className={topic===item?'selected':''} aria-pressed={topic===item} key={item} onClick={()=>setTopic(item)}>{item}</button>)}</div><div className="library-list">{libraryOptions.map(key=><button className="option" key={key} onClick={()=>setLibrary(key)}><span className="icon-tile"><Icon name={key==='E1'||key==='E2'||key==='E3'?'wave':'leaf'}/></span><span><strong>{exercises[key][0]}</strong><span className="small muted">{exercises[key][1]} · {exercises[key][2]} evidence</span></span><Icon name="chevron" size={17}/></button>)}</div></section>)}
   {page==='History'&&<section className="panel flow"><Insight sessions={store.sessions} open={()=>document.getElementById('session-list')?.focus()}/><h2 id="session-list" tabIndex={-1}>Session history</h2>{!store.sessions.length?<p className="muted">Complete a check-in to build your history.</p>:<><p className="muted">{recent.length} in the last seven days · {store.sessions.length} total</p><ul className="sessions">{[...store.sessions].reverse().map(session=><li key={session.id}><div><strong>{session.optionTitle}</strong><span className="small muted">{moods.find(m=>m.id===session.moodId)?.title??'Mixed or unsure'} · {new Date(session.timestamp).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</span></div><span className="tag">{session.beforeScore}/10 to {session.afterScore}/10</span></li>)}</ul></>}</section>}
   {page==='Settings'&&(ready?<Settings data={store} onSave={settings=>persist({...store,settings})} onSync={sessions=>persist({...store,sessions})} onErase={async()=>{await erase();setStore({settings:structuredClone(defaultSettings),sessions:[]});setStorageStatus('');}}/>:<p role="status">Opening your settings…</p>)}
   <footer className="footer"><div><Icon name="lock" size={16}/> <span>{store.settings.provider==='local'?'Local mode keeps check-ins on this device.':'Reflections use '+names[store.settings.provider]+'.'}</span></div>{stage!=='crisis'&&<button className="text-button" onClick={triggerCrisis}><Icon name="life" size={17}/> Get immediate support</button>}</footer>
  </main>
 </div>;
}
const root=document.getElementById('root');
if(root)createRoot(root).render(<StrictMode><App/></StrictMode>);
