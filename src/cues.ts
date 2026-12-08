// Short spoken cues that follow the exercise timer, so the exercise can be done with eyes closed. Pure: Player asks
// cueAt() once per elapsed second and plays whatever text comes back. Every cue is a fixed translated string, so
// npm run audio:generate can ship a clip for each (see allNarrations in narration.ts).
import type {ExerciseId} from './data';
import {pace} from './engine';
import {exerciseText} from './i18n/content';
import {translate,type Lang} from './i18n/translate';
export type CueOptions={holds?:boolean;canHold?:boolean;duration:number;lang:Lang};
export const breathingCycles=2,minPhase=1.5,muscleRound=15,muscleRelease=5,minStep=20;
export const stepwise:ExerciseId[]=['E5','E7','E8','E9'];
const isBreathing=(exercise:ExerciseId)=>exercise==='E1'||exercise==='E2'||exercise==='E3';
// Seconds per step when the timer auto-advances a stepwise exercise; 0 when it does not.
export function stepSeconds(exercise:ExerciseId|undefined,duration:number,lang:Lang){
 const count=exercise&&stepwise.includes(exercise)?exerciseText(lang,exercise).steps.length:0;
 return count>1&&duration>0?Math.max(minStep,Math.floor(duration/count)):0;
}
// The step the timer has reached; undefined for exercises the timer does not step through.
export function stepAt(exercise:ExerciseId|undefined,elapsed:number,duration:number,lang:Lang){
 const every=stepSeconds(exercise,duration,lang);
 return every?Math.min(exerciseText(lang,exercise!).steps.length-1,Math.floor(elapsed/every)):undefined;
}
export const muscleCue=(lang:Lang,group:string)=>`${group}. ${translate(lang,'muscle.tense')}`;
// The cue that starts at exactly this second of the timer, if any.
export function cueAt(exercise:ExerciseId|undefined,elapsed:number,{holds=false,canHold=true,duration,lang}:CueOptions):string|undefined{
 if(!exercise||duration<=0||elapsed<0||elapsed>duration)return undefined;
 if(elapsed===duration)return translate(lang,'cue.end');
 if(isBreathing(exercise)){
  const phases=pace(exercise,holds&&canHold),cycle=phases.reduce((sum,phase)=>sum+phase.seconds,0);
  if(elapsed>=cycle*breathingCycles)return undefined;
  let start=Math.floor(elapsed/cycle)*cycle;
  for(const phase of phases){if(start===elapsed)return phase.seconds<minPhase?undefined:translate(lang,phase.label);start+=phase.seconds;}
  return undefined;
 }
 const steps=exerciseText(lang,exercise).steps;
 if(exercise==='E6'){
  const offset=elapsed%muscleRound;
  return offset===0?muscleCue(lang,steps[Math.floor(elapsed/muscleRound)%steps.length]):offset===muscleRelease?translate(lang,'muscle.release'):undefined;
 }
 const every=stepSeconds(exercise,duration,lang);
 return every&&elapsed%every===0&&elapsed/every<steps.length?steps[elapsed/every]:undefined;
}
// Every cue one run of this exercise can speak, in order of first use (what Player preloads).
export function cuesFor(exercise:ExerciseId|undefined,options:CueOptions){
 const found=new Set<string>();
 for(let second=0;second<=options.duration;second++){const cue=cueAt(exercise,second,options);if(cue)found.add(cue);}
 if(exercise&&stepwise.includes(exercise))exerciseText(options.lang,exercise).steps.forEach(step=>found.add(step));
 return [...found];
}
// Every distinct cue string in a language: breathing phases, muscle rounds, stepwise steps, and the closing cue.
export function cueTextsFor(lang:Lang){
 const texts=new Set<string>();
 for(const exercise of ['E1','E2','E3'] as ExerciseId[])for(const holds of [false,true])pace(exercise,holds).forEach(phase=>{if(phase.seconds>=minPhase)texts.add(translate(lang,phase.label));});
 exerciseText(lang,'E6').steps.forEach(group=>texts.add(muscleCue(lang,group)));
 texts.add(translate(lang,'muscle.release'));
 stepwise.forEach(exercise=>exerciseText(lang,exercise).steps.forEach(step=>texts.add(step)));
 texts.add(translate(lang,'cue.end'));
 return [...texts];
}
