import {exercises,fallback,moods,type ExerciseId,type Mood,type MoodId,type Option} from '../../data';
import type {Session} from '../../engine';
import {langs,type Lang} from '../translate';
import {en,type Content,type OptionText} from './en';
import {fr} from './fr';
import {nl} from './nl';
export type {Content};
const all:Record<Lang,Content>={en,fr,nl};
export const content=(lang:Lang):Content=>all[lang]??en;
export const exerciseText=(lang:Lang,id:ExerciseId)=>content(lang).exercises[id];
const isMoodId=(id:string):id is MoodId=>id in en.moods;
export const moodText=(lang:Lang,mood:Pick<Mood,'id'>)=>isMoodId(mood.id)?content(lang).moods[mood.id]:content(lang).fallback;
// Title, length label, and optional instruction for an option. Mood-specific text wins; otherwise the first exercise's own text.
export function optionText(lang:Lang,option:Option){
 const c=content(lang);const first=option.exerciseIds[0];const exercise=first?c.exercises[first]:undefined;
 const custom:OptionText|undefined=option.textOf?c.moods[option.textOf].options[option.slot]:undefined;
 return {title:custom?.title??exercise?.title??'',length:custom?.length??exercise?.length??'',note:custom?.note};
}
// Title for a stored session in the current language: look the chosen option up by its stable id, then fall back to the saved title.
export function sessionTitle(lang:Lang,session:Pick<Session,'moodId'|'optionChosen'|'optionTitle'>){
 const mood=moods.find(m=>m.id===session.moodId)??(session.moodId.startsWith('mixed_')?fallback(session.moodId.slice(6)):undefined);
 const option=mood?.options.find(o=>o.id===session.optionChosen);
 if(option)return optionText(lang,option).title;
 const single=/^(E\d+)-(?:Quick|Deeper|Do something)$/.exec(session.optionChosen)?.[1];
 return single&&single in exercises?exerciseText(lang,single as ExerciseId).title:session.optionTitle;
}
// Lowercase, strip accents, and turn apostrophes and punctuation into single spaces, padded so phrases match whole words.
export const fold=(text:string)=>' '+text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
const phrases=moods.flatMap(mood=>langs.flatMap(lang=>content(lang).moods[mood.id].phrases).map(phrase=>({mood,phrase:fold(phrase)}))).sort((a,b)=>b.phrase.length-a.phrase.length);
// Match typed text against every language's phrases (people mix languages); the longest matching phrase wins.
export function matchingMood(text:string){const folded=fold(text);return phrases.find(({phrase})=>folded.includes(phrase))?.mood;}
