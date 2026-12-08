import {useEffect,useState} from 'react';
import {exercises,type ExerciseId,type Mood,type Option} from './data';
import {crisis,noHolds,pace,type Settings} from './engine';
import {AudioGuide} from './AudioGuide';

export function Player({option,mood,settings,onFinish,onStop,onCrisis}:{option:Option;mood:Mood;settings:Settings;onFinish:()=>void;onStop:()=>void;onCrisis:()=>void}){
 const [index,choose]=useState(0);
 const [step,setStep]=useState(0);
 const [elapsed,setElapsed]=useState(0);
 const [started,setStarted]=useState<number|null>(null);
 const [holds,setHolds]=useState(false);
 const [dizzy,setDizzy]=useState(false);
 const [note,setNote]=useState('');
 const [time,setTime]=useState('');
 const exercise=option.exerciseIds[index];
 const data=exercise?exercises[exercise]:undefined;
 const breathing=exercise==='E1'||exercise==='E2'||exercise==='E3';
 const muscle=exercise==='E6';
 const duration=option.seconds??data?.[4]??0;
 const steps=data?.[5]??[];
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
 useEffect(()=>{
  if(muscle&&started!==null&&elapsed>0&&elapsed%15===0)setStep(Math.min(steps.length-1,Math.floor(elapsed/15)%steps.length));
 },[elapsed,muscle,started,steps.length]);
 const reset=()=>{setStarted(null);setElapsed(0);setStep(0);};
 const remaining=duration-elapsed;
 const clock=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
 const editNote=(v:string)=>{if(crisis(v))onCrisis();else setNote(v);};
 function toggleTimer(){if(started!==null){setStarted(null);return;} const from=remaining?elapsed:0;setElapsed(from);setStarted(Date.now()-from*1000);}
 function switchExercise(i:number){reset();choose(i);setDizzy(false);setHolds(false);setNote('');setTime('');}
 const title=option.exerciseIds.length>1?data?.[0]:option.title;
 const narration=[title,'You can keep your eyes open. It is fine to stop at any time.',option.customInstruction,muscle?'Move from feet to face. Tense each muscle group gently for five seconds, then release for ten seconds.':exercise==='E3'?(holds&&canHold?'Breathe in, hold gently, breathe out, and rest for four seconds each.':'Breathe in gently for four seconds and out for four seconds.'):[...steps].join(' ')].filter(Boolean).join(' ');
 return <section className="panel flow player">
  <div className="between"><span className="tag">{option.slot} · {option.lengthLabel}</span><button className="quiet danger" onClick={()=>{setStarted(null);onStop();}}>Stop</button></div>
  <h2>{title}</h2><p className="muted">It’s fine to stop at any time. You can keep your eyes open.</p>
  {option.exerciseIds.length>1&&<div className="choice-row" aria-label="Exercise choices">{option.exerciseIds.map((id:ExerciseId,i)=><button key={id} className={index===i?'selected':''} aria-pressed={index===i} onClick={()=>switchExercise(i)}>{exercises[id][0]}</button>)}</div>}
  {option.customInstruction&&<p>{option.customInstruction}</p>}
  {breathing&&<div className="breathe">
   <div className={'pacer '+(dizzy?'stopped ':'')+(started!==null&&!dizzy&&phase?.grow?'expand':'')} aria-hidden="true"></div>
   <div className="pace-label" aria-live="polite">{dizzy?'Return to normal breathing':started===null?'Breathe at your own pace':phase?.label}</div>
   {exercise==='E3'&&<label className="inline"><input type="checkbox" checked={holds&&canHold} disabled={!canHold||dizzy} onChange={event=>{reset();setHolds(event.target.checked);}}/> Include breath holds</label>}
   <button className="text-button" onClick={()=>{reset();setDizzy(true);}}>Feeling dizzy or tingly?</button>
   {dizzy&&<p role="status">The pacer has stopped. Let your breathing return to its normal rhythm.</p>}
  </div>}
  {!dizzy&&(steps.length>0&&(breathing?<ol className="steps">{steps.map(item=><li key={item}>{item}</li>)}</ol>:<div className="step-card">
    {steps.length>1&&<div className="small muted">Step {step+1} of {steps.length}</div>}
    <p>{muscle?<>{steps[step]}. {started!==null?(elapsed%15<5?'Tense gently for five seconds.':'Release for ten seconds.'):'Tense for five seconds, then release for ten.'}</>:steps[step]}</p>
    {steps.length>1&&<div className="row"><button className="quiet" disabled={!step} onClick={()=>setStep(step-1)}>Previous step</button><button className="quiet" disabled={step===steps.length-1} onClick={()=>setStep(step+1)}>Next step</button></div>}
  </div>))}
  {['E4','E10','E12','E13'].includes(exercise)||!exercise?<label className="field">{exercise==='E4'?'One word for the feeling':exercise==='E12'?'What’s on your mind?':exercise==='E10'?'My next small action':'A private note (optional)'}
   {exercise==='E4'?<input value={note} maxLength={70} onChange={e=>editNote(e.target.value)}/>:<textarea rows={2} value={note} onChange={e=>editNote(e.target.value)}/>}</label>:null}
  {exercise==='E12'&&<label className="field">When will you make time for it?<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>}
  {!dizzy&&<AudioGuide text={narration} config={settings.speech} apiKey={settings.providers.openrouter.key}/>}
  {duration>0&&!dizzy&&<div className="timer row"><output aria-label="Time remaining">{clock}</output><button className="quiet" onClick={toggleTimer}>{started!==null?'Pause timer':elapsed&&remaining?'Resume timer':remaining?'Start timer':'Restart timer'}</button>{muscle&&started!==null&&<span className="muted">{15-elapsed%15}s in this round</span>}</div>}
  <p className="small muted">{data?data[2]+' evidence · '+data[3]:''}</p>
  <button className="primary" onClick={()=>{setStarted(null);onFinish();}}>Check in again</button>
 </section>;
}
