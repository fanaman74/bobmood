import {StrictMode,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {exerciseIds,fallback,moods,type ExerciseId,type Mood,type Option,type Zone} from './data';
import {benefit,countries,crisis,defaultSettings,emergency,gpCheck,helpLinks,id,rank,safeExercise,weekly,type Country,type Session,type Store} from './engine';
import {names,reflect} from './providers';
import {LanguageProvider,langs,speechLocale,translate,useT,type Key,type Lang,type Params} from './i18n';
import {content,exerciseText,matchingMood,moodText,optionText,sessionTitle} from './i18n/content';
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
const navigation:Record<Page,[IconName,'checkin'|'exercises'|'history'|'settings']>={'Check-in':['check','checkin'],Exercises:['grid','exercises'],History:['history','history'],Settings:['settings','settings']};
const zoneIcon:Record<Zone,IconName>={wired:'wave',lively:'spark',heavy:'circle',calm:'leaf'};
type Topic='all'|'breathing'|'movement'|'reflection';
const libraryMood={...fallback('steady'),avoid:[]};

function Score({selected,onChange}:{selected:number|null;onChange:(n:number)=>void}){
 const {t}=useT();
 return <><div className="score" role="group" aria-label={t('score.aria')}>{Array.from({length:11},(_,n)=><button className={n===selected?'selected':''} type="button" aria-pressed={n===selected} key={n} onClick={()=>onChange(n)}>{n}</button>)}</div><div className="between small muted"><span>{t('score.low')}</span><span>{t('score.high')}</span></div></>;
}
function Insight({sessions,open}:{sessions:Session[];open:()=>void}){
 const {t,lang}=useT();
 const {recent,best}=weekly(sessions,undefined,session=>sessionTitle(lang,session));
 return <section className="insight"><div className="icon-tile"><Icon name="history" size={18}/></div><div><h2>{t('insight.title')}</h2><p>{best?t('insight.best',{option:best}):recent.length?t('insight.count',{n:recent.length}):t('insight.empty')}</p><button className="text-button" onClick={open}>{t('insight.view')}</button></div></section>;
}
function MoodMap({active,choose,disabled}:{active:Zone|undefined;choose:(zone:Zone)=>void;disabled:boolean}){
 const {t}=useT();
 return <section className="panel map"><h2>{t('map.title')}</h2><p className="muted">{t('map.prompt')}</p>
  <div className="map-plot"><span className="axis axis-top">{t('map.more')}</span><div className="quadrants">{(['wired','lively','heavy','calm'] as Zone[]).map(zone=><button type="button" className={'zone '+zone+(active===zone?' zone-active':'')} aria-pressed={active===zone} disabled={disabled} onClick={()=>choose(zone)} key={zone}><Icon name={zoneIcon[zone]}/><strong>{t(`zone.${zone}`)}</strong><span>{t(`zone.${zone}.hint`)}</span></button>)}</div><span className="axis axis-bottom">{t('map.less')}</span><div className="axis axis-valence"><span>{t('map.unpleasant')}</span><span>{t('map.pleasant')}</span></div></div>
 </section>;
}
function CrisisCard({initialCountry,close}:{initialCountry:Country;close:()=>void}){
 const {t,lang}=useT();
 const [country,setCountry]=useState(initialCountry);
 const french=<a className="quiet support-link" href="https://www.preventionsuicide.be/" target="_blank" rel="noreferrer">{t('crisis.french')}</a>;
 return <section className="panel flow crisis" role="alert">
  <h2>{t('crisis.title')}</h2><p>{t('crisis.body')}</p>
  <label className="field">{t('crisis.where')}<select value={country} onChange={e=>setCountry(e.target.value as Country)}>{countries.map(key=><option key={key} value={key}>{t(`country.${key}`)}</option>)}</select></label>
  {emergency[country]?<a className="primary support-link" href={'tel:'+emergency[country]}>{t('crisis.call',{number:emergency[country]})}</a>:<p>{t('crisis.local')}</p>}
  {country==='BE'&&lang==='fr'&&french}
  {country==='BE'&&<a className="quiet support-link" href="tel:1813">{t('crisis.zelfmoordlijn')}</a>}
  {country==='BE'&&<div className="row">{lang!=='fr'&&<a href="https://www.preventionsuicide.be/" target="_blank" rel="noreferrer">{t('crisis.french')}</a>}<a href="https://www.chsbelgium.org/helpline/" target="_blank" rel="noreferrer">{t('crisis.english')}</a></div>}
  <a className="quiet support-link" href={helpLinks[country]} target="_blank" rel="noreferrer">{t('crisis.find',{place:country==='INTL'?t('crisis.yourCountry'):t(`country.${country}`)})}</a>
  <button className="text-button" onClick={close}>{t('crisis.return')}</button>
 </section>;
}
export function App(){
 const [store,setStore]=useState<Store>({settings:structuredClone(defaultSettings),sessions:[]});
 const [ready,setReady]=useState(false);
 const [storageStatus,setStorageStatus]=useState<Key|''>('');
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
 const [voiceStatus,setVoiceStatus]=useState<Key|''>('');
 const [providerStatus,setProviderStatus]=useState<Key|''>('');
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
 const [topic,setTopic]=useState<Topic>('all');
 const lang=store.settings.language;
 const t=(key:Key,params?:Params)=>translate(lang,key,params);
 const speechWindow=window as Window&{SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech};
 const Recognizer=speechWindow.SpeechRecognition??speechWindow.webkitSpeechRecognition;
 useEffect(()=>{let mounted=true;read().then(v=>{if(mounted)setStore(v);}).catch(()=>{if(mounted)setStorageStatus('status.readFailed');}).finally(()=>{if(mounted)setReady(true);});return()=>{mounted=false;};},[]);
 useEffect(()=>{if(initialPhase.current){initialPhase.current=false;return;}if(stage!=='open'||page!=='Check-in') {const element=phasePanel.current?.querySelector<HTMLElement>('h2')??heading.current;if(element){element.tabIndex=-1;element.focus();}}},[stage,page]);
 useEffect(()=>()=>{speech.current?.stop();},[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 async function persist(value:Store){await save(value);setStore(value);setStorageStatus('');}
 // The Player's Voice cues toggle; like the language switch it waits for stored settings so it cannot overwrite them.
 function saveCues(cues:boolean){if(!ready)return;const next={...store,settings:{...store.settings,speech:{...store.settings.speech,cues}}};setStore(next);save(next).catch(()=>setStorageStatus('status.sessionOnly'));}
 async function chooseLanguage(language:Lang){if(!ready)return;const next={...store,settings:{...store.settings,language}};setStore(next);try{await save(next);}catch{setStorageStatus('status.sessionOnly');}}
 function stopVoice(){speech.current?.stop();setCapturing(false);}
 function reset(){
  generation.current++;stopVoice();setStage('open');setMood(undefined);setFilter(undefined);setEntry('');setName('');setReflection('');setActivation('');setScore(null);setAfter(null);setOptions([]);setChosen(undefined);setLibrary(undefined);setResult(undefined);setGp(false);setTurns(0);setCheckouts(0);setSubmitting(false);setProviderStatus('');setVoiceStatus('');
 }
 function navigate(next:Page){if(stage==='crisis')return;if(next!==page){reset();setPage(next);}}
 function triggerCrisis(){reset();setPage('Check-in');setStage('crisis');}
 function selectMood(m:Mood){const title=moodText(lang,m).title;generation.current++;stopVoice();setSubmitting(false);setMood(m);setName(title);setReflection(t('reflect.noticing',{feeling:title.toLowerCase()}));setStage('name');}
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
  const local=ongoing?t('reflect.ongoing',{quote}):t('reflect.hearing',{quote});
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
  if(!config.key||!config.model){setProviderStatus('status.needsKey');return;}
  const token=++generation.current;
  setSubmitting(true);
  try{const response=await reflect(config,message,lang);if(generation.current===token&&response)setReflection(response);}
  catch{if(generation.current===token)setProviderStatus('status.providerDown');}
  finally{if(generation.current===token)setSubmitting(false);}
 }
 function voice(){
  if(!Recognizer)return;
  if(capturing){stopVoice();return;}
  const recognition=new Recognizer();
  speech.current=recognition;
  recognition.lang=speechLocale(lang,store.settings.country);
  recognition.onresult=event=>{const message=Array.from(event.results).map(r=>r[0].transcript).join(' ');if(crisis(message))triggerCrisis();else setEntry(current=>[current,message].filter(Boolean).join(' ').slice(0,2000));};
  recognition.onerror=()=>{setVoiceStatus('voice.unavailable');setCapturing(false);};
  recognition.onend=()=>setCapturing(false);
  try{recognition.start();setCapturing(true);setVoiceStatus('voice.listening');}
  catch{setVoiceStatus('voice.failed');}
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
  const session:Session={id:id(),moodId:mood.id,quadrant:mood.zone,optionsOffered:options.map(option=>option.id),optionChosen:chosen.id,optionTitle:optionText('en',chosen).title,beforeScore:score,afterScore:after,benefit:delta,finished:true,timestamp:date.toISOString(),timeOfDay:date.getHours()<12?'morning':date.getHours()<18?'afternoon':'evening'};
  const sessions=[...store.sessions,session];
  const showGp=!store.settings.gpSuggestionShown&&gpCheck(sessions);
  const next={settings:{...store.settings,gpSuggestionShown:store.settings.gpSuggestionShown||showGp},sessions};
  setSubmitting(true);
  try{await persist(next);}catch{setStore(next);setStorageStatus('status.sessionOnly');}
  finally{setSubmitting(false);}
  setGp(showGp);setResult(delta);setCheckouts(checkouts+1);setStage('done');
 }
 const canMap=stage==='open';
 const showMeadow=page==='Check-in'&&stage==='open';
 const voiceButton=Recognizer&&<button type="button" className="quiet voice" aria-label={t(capturing?'voice.stop':'voice.dictate')} title={t(capturing?'voice.stop':'voice.dictate')} onClick={voice}><Icon name="mic" size={19}/>{t(capturing?'voice.stop':'voice.use')}</button>;
 const compose=(ongoing=false)=><form className="compose" onSubmit={event=>void listen(event,ongoing)}>
  <label className="sr-only" htmlFor="feeling">{t(ongoing?'compose.labelOngoing':'compose.label')}</label>
  <textarea id="feeling" value={entry} onChange={e=>setEntry(e.target.value)} placeholder={t(ongoing?'compose.placeholderOngoing':'compose.placeholder')} rows={3} maxLength={2000}/>
  <div className="between compose-actions">{voiceButton||<span/>}<button className="primary" disabled={!entry.trim()||submitting} type="submit">{t('common.continue')}</button></div>
  {voiceStatus&&<div className="small muted" role="status">{capturing?t('voice.listening'):voiceStatus==='voice.listening'?'':t(voiceStatus)}</div>}
 </form>;
 const progress=stage==='open'?0:stage==='name'?1:stage==='body'||stage==='score'?2:stage==='options'||stage==='talk'?3:4;
 function pick(option:Option){setChosen(option);setAfter(null);setStage('exercise');}
 function renderCheck(){
  switch(stage){
   case 'crisis':return <CrisisCard initialCountry={store.settings.country} close={reset}/>;
   case 'open':return <section className="panel check-panel">
    <div className="check-title"><div className="icon-tile"><Icon name="leaf"/></div><div><h2>{t('check.title')}</h2><p className="muted">{t('check.prompt')}</p></div></div>
    {compose()}
    <section className="mood-picker" aria-label={t('check.moods')}><div className="between"><h3>{filter?t(`group.${filter}`):t('check.choose')}</h3>{filter&&<button className="text-button" onClick={()=>setFilter(undefined)}>{t('check.showAll')}</button>}</div>
    <div className="mood-list">{moods.filter(m=>!filter||filter===m.zone).map(m=><button title={moodText(lang,m).example} onClick={()=>selectMood(m)} className={'mood-chip '+m.zone} key={m.id}><span aria-hidden="true"/>{moodText(lang,m).title}</button>)}<button className="mood-chip other" onClick={()=>{setReflection(t('reflect.unsure'));setStage('name');}}>{t('check.mixed')}</button></div>
    </section>
   </section>;
   case 'name':return <section className="panel flow"><p className="reflection" aria-live="polite">{reflection}</p><h2>{t('name.title')}</h2><form className="flow compact" onSubmit={nameMood}><label className="sr-only" htmlFor="feelword">{t('name.label')}</label><input id="feelword" value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder={t('name.placeholder')}/><div className="row"><button className="primary" type="submit">{t('common.continue')}</button><button className="quiet" type="button" onClick={()=>{if(crisis(name))triggerCrisis();else setStage('body');}}>{t('name.skip')}</button></div></form></section>;
   case 'body':return <section className="panel flow"><h2>{t('body.title')}</h2><div className="body-options">{(['wired','heavy','steady'] as const).map(value=><button key={value} onClick={()=>place(value)}><strong>{t(`body.${value}`)}</strong><span>{t(`body.${value}.hint`)}</span></button>)}</div></section>;
   case 'score':return <section className="panel flow"><h2>{t('score.title')}</h2><p className="muted">{t('score.prompt')}</p><Score selected={score} onChange={setScore}/><button className="primary" disabled={score===null} onClick={offer}>{t('score.next')}</button></section>;
   case 'options':return <section className="panel flow"><div className="between"><span className={'tag '+mood?.zone}>{mood&&content(lang).zones[mood.zone]}</span><span className="small muted">{t('options.start',{score:score??''})}</span></div><h2>{t('options.title')}</h2><div className="option-list">{options.map((option,i)=><button key={option.id} className={'option '+(!i?'recommended':'')} onClick={()=>pick(option)}><span className="icon-tile"><Icon name={i===0?'leaf':i===1?'wave':'circle'}/></span><span><span className="small muted">{content(lang).slots[option.slot]} · {optionText(lang,option).length}</span><strong>{optionText(lang,option).title}</strong></span><Icon name="chevron" size={17}/></button>)}</div><button className="text-button" onClick={()=>{setTurns(0);setStage('talk');}}>{t('options.talk')}</button></section>;
   case 'talk':return <section className="panel flow"><h2>{t('talk.title')}</h2><p className="reflection" aria-live="polite">{turns?reflection:t('talk.prompt')}</p>{compose(true)}<button className="quiet" onClick={()=>{generation.current++;setSubmitting(false);stopVoice();setStage('options');}}>{t('talk.back')}</button></section>;
   case 'exercise':return chosen&&mood?<Player key={chosen.id} option={chosen} mood={mood} settings={store.settings} onFinish={()=>setStage('checkout')} onStop={()=>setStage('options')} onCrisis={triggerCrisis} onCues={saveCues}/>:null;
   case 'checkout':return <section className="panel flow"><h2>{t('checkout.title')}</h2><p className="muted">{t('checkout.started',{score:score??''})}</p><Score selected={after} onChange={setAfter}/><button className="primary" disabled={after===null||submitting||!ready} onClick={()=>void checkout()}>{t('checkout.save')}</button></section>;
   case 'done':return <section className="panel flow"><div className="icon-tile"><Icon name="check"/></div><h2>{t('done.title')}</h2><p>{t('done.change',{before:score??'',after:after??''})}</p>
    {gp&&<p className="callout">{t('done.gp')}</p>}
    {store.sessions.length>0&&store.sessions.length%4===0&&<p className="callout">{t('done.talk')}</p>}
    {result!==undefined&&result<2&&checkouts<3&&<><p>{t('done.another')}</p><div className="row">{options.filter(o=>o.id!==chosen?.id&&!store.sessions.slice(-checkouts).some(s=>s.optionChosen===o.id)).map(o=><button key={o.id} className="quiet" onClick={()=>{setScore(after);pick(o);}}>{optionText(lang,o).title}</button>)}</div></>}
    <button className="primary" onClick={reset}>{t('done.new')}</button></section>;
  }
 }
 const libraryOptions=exerciseIds.filter(key=>safeExercise(key,libraryMood,store.settings)).filter(key=>topic==='all'||(topic==='breathing'?['E1','E2','E3'].includes(key):topic==='movement'?['E6','E11','E15'].includes(key):!['E1','E2','E3','E6','E11','E15'].includes(key)));
 const recent=weekly(store.sessions).recent;
 return <LanguageProvider lang={lang}><div className={'shell '+(mood?.sleep&&stage!=='crisis'?'night':'')}>
  <a className="skip" href="#main">{t('shell.skip')}</a>
  <header className="header"><div className="header-inner">
   <button className="brand" onClick={()=>navigate('Check-in')} aria-label={t('shell.brand')}><img src="/assets/icon.svg" width="39" height="39" alt=""/><span>BobMood</span></button>
   <nav aria-label={t('shell.nav')}>{(Object.keys(navigation) as Page[]).map(label=><button disabled={stage==='crisis'} aria-current={page===label?'page':undefined} className={page===label?'current':''} key={label} onClick={()=>{if(label===page&&showMeadow){const main=document.getElementById("main");main?.focus({preventScroll:true});main?.scrollIntoView();}else navigate(label);}}><Icon name={navigation[label][0]} size={18}/><span>{t(`nav.${navigation[label][1]}`)}</span></button>)}</nav>
   <div className="header-end"><div className="lang-switch" role="group" aria-label={t('lang.label')}>{langs.map(code=><button type="button" key={code} lang={code} aria-pressed={lang===code} disabled={!ready} aria-label={translate(code,`lang.${code}`)} onClick={()=>void chooseLanguage(code)}>{code.toUpperCase()}</button>)}</div>
   <span className="mode"><span aria-hidden="true"/>{store.settings.provider==='local'?t('provider.local'):names[store.settings.provider]}{store.settings.provider!=='local'&&<span className="model-name"> · {store.settings.providers[store.settings.provider].model}</span>}</span></div>
  </div></header>
  {showMeadow&&<MeadowHero heading={heading}/>}
  <main id="main" tabIndex={-1} className={showMeadow?"container meadow-home":"container"}>
   {!showMeadow&&<div className="welcome"><h1 tabIndex={-1} ref={heading}>{stage==='crisis'?t('page.crisis.title'):t(`page.${navigation[page][1]}.title`)}</h1>{stage!=='crisis'&&<p>{t(`page.${navigation[page][1]}.intro`)}</p>}</div>}
   {storageStatus&&stage!=='crisis'&&<p className="callout" role="status">{t(storageStatus)}</p>}
   {page==='Check-in'&&<div className={stage==='crisis'?'single-column':'workspace'}>
    <div ref={phasePanel}>
     {stage!=='crisis'&&stage!=='open'&&stage!=='done'&&<div className="progress"><button className="text-button" onClick={reset}>{t('progress.over')}</button><span className="small muted">{t('progress.step',{n:Math.min(progress+1,5)})}</span></div>}
     {renderCheck()}
     {providerStatus&&stage!=='crisis'&&<p className="small muted" role="status">{t(providerStatus)}</p>}
    </div>
    {stage!=='crisis'&&<aside aria-label={t('shell.context')}><MoodMap disabled={!canMap} active={filter??mood?.zone} choose={chooseZone}/><Insight sessions={store.sessions} open={()=>navigate('History')}/></aside>}
   </div>}
   {page==='Exercises'&&(library?<div className="single-column" ref={phasePanel}><Player key={library} option={{id:library,slot:'Quick',exerciseIds:[library]}} mood={libraryMood} settings={store.settings} onCrisis={triggerCrisis} onFinish={()=>setLibrary(undefined)} onStop={()=>setLibrary(undefined)} onCues={saveCues}/></div>:<section className="panel flow"><div className="choice-row" aria-label={t('library.categories')}>{(['all','breathing','movement','reflection'] as Topic[]).map(item=><button className={topic===item?'selected':''} aria-pressed={topic===item} key={item} onClick={()=>setTopic(item)}>{t(`topic.${item}`)}</button>)}</div><div className="library-list">{libraryOptions.map(key=><button className="option" key={key} onClick={()=>setLibrary(key)}><span className="icon-tile"><Icon name={key==='E1'||key==='E2'||key==='E3'?'wave':'leaf'}/></span><span><strong>{exerciseText(lang,key).title}</strong><span className="small muted">{exerciseText(lang,key).length} · {t('library.evidence',{level:exerciseText(lang,key).level})}</span></span><Icon name="chevron" size={17}/></button>)}</div></section>)}
   {page==='History'&&<section className="panel flow"><Insight sessions={store.sessions} open={()=>document.getElementById('session-list')?.focus()}/><h2 id="session-list" tabIndex={-1}>{t('history.title')}</h2>{!store.sessions.length?<p className="muted">{t('history.empty')}</p>:<><p className="muted">{t('history.summary',{recent:recent.length,total:store.sessions.length})}</p><ul className="sessions">{[...store.sessions].reverse().map(session=><li key={session.id}><div><strong>{sessionTitle(lang,session)}</strong><span className="small muted">{moodText(lang,{id:session.moodId}).title} · {new Date(session.timestamp).toLocaleDateString(lang,{month:'short',day:'numeric',year:'numeric'})}</span></div><span className="tag">{t('history.change',{before:session.beforeScore,after:session.afterScore})}</span></li>)}</ul></>}</section>}
   {page==='Settings'&&(ready?<Settings data={store} onLanguage={chooseLanguage} onSave={settings=>persist({...store,settings})} onSync={sessions=>persist({...store,sessions})} onErase={async()=>{await erase();setStore({settings:structuredClone(defaultSettings),sessions:[]});setStorageStatus('');}}/>:<p role="status">{t('settings.opening')}</p>)}
   <footer className="footer"><div><Icon name="lock" size={16}/> <span>{store.settings.provider==='local'?t('footer.local'):t('footer.remote',{provider:names[store.settings.provider]})}</span></div>{stage!=='crisis'&&<button className="text-button" onClick={triggerCrisis}><Icon name="life" size={17}/> {t('footer.support')}</button>}</footer>
  </main>
 </div></LanguageProvider>;
}
const root=document.getElementById('root');
if(root)createRoot(root).render(<StrictMode><App/></StrictMode>);
