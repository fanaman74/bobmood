import {useEffect,useRef,useState} from 'react';
import {exercises,type ExerciseId,type Mood,type Option} from './data';
import {content,exerciseText,optionText} from './i18n/content';
import {narrationFor} from './narration';
import {crisis,noHolds,pace,type Settings} from './engine';
import {AudioGuide} from './AudioGuide';
import {speechLocale,useT} from './i18n';
import {stepwise,stepSeconds} from './cues';
import {useCues} from './useCues';

// onCues: remembers the Voice cues toggle in settings.speech.cues.
export function Player({option,mood,settings,onFinish,onStop,onCrisis,onCues}:{option:Option;mood:Mood;settings:Settings;onFinish:()=>void;onStop:()=>void;onCrisis:()=>void;onCues?:(on:boolean)=>void}){
 const {t,lang}=useT();
 const [index,choose]=useState(0);
 const [step,setStep]=useState(0);
 const [elapsed,setElapsed]=useState(0);
 const [started,setStarted]=useState<number|null>(null);
 const [holds,setHolds]=useState(false);
 const [dizzy,setDizzy]=useState(false);
 const [note,setNote]=useState('');
 const [time,setTime]=useState('');
 const [cuesOn,setCuesOn]=useState(settings.speech.cues);
 const [quietNarration,setQuietNarration]=useState(0);
 const narrating=useRef(false);
 const exercise=option.exerciseIds[index];
 const data=exercise?exercises[exercise]:undefined;
 const info=exercise?exerciseText(lang,exercise):undefined;
 const text=optionText(lang,option);
 const breathing=exercise==='E1'||exercise==='E2'||exercise==='E3';
 const muscle=exercise==='E6';
 const duration=option.seconds??data?.seconds??0;
 const steps=info?.steps??[];
 const canHold=!noHolds(mood,settings);
 const phases=breathing?pace(exercise,holds&&canHold):[];
 const cycle=phases.reduce((count,phase)=>count+phase.seconds,0);
 let offset=cycle?elapsed%cycle:0;
 const phase=phases.find(current=>{if(offset<current.seconds)return true;offset-=current.seconds;return false;});
 useEffect(()=>{
  if(started===null||!duration)return;
  const timer=window.setInterval(()=>{
   const value=Math.min(duration,Math.floor((Date.now()-started)/1000));
   setElapsed(value);
   if(value>=duration)setStarted(null);
  },200);
  return ()=>window.clearInterval(timer);
 },[started,duration]);
 const locale=speechLocale(lang,settings.country);
 const cueMode=settings.speech.mode!=='off';
 // Cues never talk over the long narration: they are skipped while it plays, and starting the timer stops it.
 const cues=useCues({exercise,elapsed,running:started!==null,duration,holds,canHold,lang,locale,speech:settings.speech,enabled:cuesOn&&!dizzy,blocked:()=>narrating.current});
 const every=stepSeconds(exercise,duration,lang);
 useEffect(()=>{
  if(started===null)return;
  if(muscle&&elapsed%15===0)setStep(Math.min(steps.length-1,Math.floor(elapsed/15)%steps.length));
  if(every&&elapsed%every===0&&elapsed/every<steps.length)setStep(elapsed/every);
 },[elapsed,muscle,started,steps.length,every]);
 const reset=()=>{cues.stop();setStarted(null);setElapsed(0);setStep(0);};
 const go=(next:number)=>{setStep(next);if(exercise&&stepwise.includes(exercise))void cues.say(steps[next]);};
 const remaining=duration-elapsed;
 const clock=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
 const editNote=(v:string)=>{if(crisis(v))onCrisis();else setNote(v);};
 function toggleTimer(){if(started!==null){setStarted(null);return;} const from=remaining?elapsed:0;if(cuesOn&&cueMode){narrating.current=false;setQuietNarration(n=>n+1);}setElapsed(from);setStarted(Date.now()-from*1000);}
 function switchExercise(i:number){reset();choose(i);setDizzy(false);setHolds(false);setNote('');setTime('');}
 const title=option.exerciseIds.length>1?info?.title:text.title;
 const narration=narrationFor({option,exerciseIndex:index,holds,canHold,lang});
 return <section className="panel flow player">
  <div className="between"><span className="tag">{content(lang).slots[option.slot]} · {text.length}</span><button className="quiet danger" onClick={()=>{cues.stop();setStarted(null);onStop();}}>{t('player.stop')}</button></div>
  <h2>{title}</h2><p className="muted">{t('player.reassure')}</p>
  {option.exerciseIds.length>1&&<div className="choice-row" aria-label={t('player.choices')}>{option.exerciseIds.map((id:ExerciseId,i)=><button key={id} className={index===i?'selected':''} aria-pressed={index===i} onClick={()=>switchExercise(i)}>{exerciseText(lang,id).title}</button>)}</div>}
  {text.note&&<p>{text.note}</p>}
  {breathing&&<div className="breathe">
   <div className={'pacer '+(dizzy?'stopped ':'')+(started!==null&&!dizzy&&phase?.grow?'expand':'')} aria-hidden="true"></div>
   <div className="pace-label" aria-live="polite">{dizzy?t('player.normal'):started===null?t('player.ownPace'):phase&&t(phase.label)}</div>
   {exercise==='E3'&&<label className="inline"><input type="checkbox" checked={holds&&canHold} disabled={!canHold||dizzy} onChange={event=>{reset();setHolds(event.target.checked);}}/> {t('player.holds')}</label>}
   <button className="text-button" onClick={()=>{reset();setDizzy(true);}}>{t('player.dizzy')}</button>
   {dizzy&&<p role="status">{t('player.stopped')}</p>}
  </div>}
  {!dizzy&&(steps.length>0&&(breathing?<ol className="steps">{steps.map(item=><li key={item}>{item}</li>)}</ol>:<div className="step-card">
    {steps.length>1&&<div className="small muted">{t('player.step',{n:step+1,total:steps.length})}</div>}
    <p>{muscle?<>{steps[step]}. {t(started!==null?(elapsed%15<5?'muscle.tense':'muscle.release'):'muscle.idle')}</>:steps[step]}</p>
    {steps.length>1&&<div className="row"><button className="quiet" disabled={!step} onClick={()=>go(step-1)}>{t('player.prev')}</button><button className="quiet" disabled={step===steps.length-1} onClick={()=>go(step+1)}>{t('player.next')}</button></div>}
  </div>))}
  {['E4','E10','E12','E13'].includes(exercise)||!exercise?<label className="field">{t(exercise==='E4'?'note.E4':exercise==='E12'?'note.E12':exercise==='E10'?'note.E10':'note.other')}
   {exercise==='E4'?<input value={note} maxLength={70} onChange={e=>editNote(e.target.value)}/>:<textarea rows={2} value={note} onChange={e=>editNote(e.target.value)}/>}</label>:null}
  {exercise==='E12'&&<label className="field">{t('note.when')}<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>}
  {!dizzy&&<AudioGuide lang={lang} locale={locale} text={narration} config={settings.speech} apiKey={settings.providers.openrouter.key} stopSignal={quietNarration} onActive={active=>{narrating.current=active;if(active)cues.stop();}}/>}
  {duration>0&&!dizzy&&<div className="timer row"><output aria-label={t('timer.label')}>{clock}</output><button className="quiet" onClick={toggleTimer}>{t(started!==null?'timer.pause':elapsed&&remaining?'timer.resume':remaining?'timer.start':'timer.restart')}</button>{muscle&&started!==null&&<span className="muted">{t('muscle.round',{n:15-elapsed%15})}</span>}{cueMode&&<label className="inline"><input type="checkbox" checked={cuesOn} onChange={event=>{const on=event.target.checked;if(!on)cues.stop();setCuesOn(on);onCues?.(on);}}/> {t('player.cues')}</label>}</div>}
  <p className="small muted">{data&&info?t('player.evidence',{level:info.level,source:data.source}):''}</p>
  <button className="primary" onClick={()=>{cues.stop();setStarted(null);onFinish();}}>{t('player.done')}</button>
 </section>;
}
