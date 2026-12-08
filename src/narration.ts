import {exerciseIds,fallback,moods,type Option} from './data';
import {exerciseText,optionText} from './i18n/content';
import {translate,type Lang} from './i18n/translate';
import {cueTextsFor} from './cues';
export type NarrationInput={option:Option;exerciseIndex?:number;holds?:boolean;canHold?:boolean;lang:Lang};
// The exact text Player hands to AudioGuide: title, reassurance, any option instruction, then the exercise's own guidance.
export function narrationFor({option,exerciseIndex=0,holds=false,canHold=true,lang}:NarrationInput){
 const exercise=option.exerciseIds[exerciseIndex];
 const info=exercise?exerciseText(lang,exercise):undefined;
 const text=optionText(lang,option);
 const title=option.exerciseIds.length>1?info?.title:text.title;
 const guidance=exercise==='E6'?translate(lang,'narration.muscle'):exercise==='E3'?translate(lang,holds&&canHold?'narration.boxHolds':'narration.box'):(info?.steps??[]).join(' ');
 return [title,translate(lang,'narration.intro'),text.note,guidance].filter(Boolean).join(' ');
}
export type NarrationEntry={text:string;title:string;detail:string};
// Every distinct narration the app can produce in a language, plus the Settings voice preview. Over-enumerates on purpose:
// mood options as authored, the same options without mood text (rank() replacements and explore picks drop it),
// fallback and library moods, and each exercise as a standalone option, each with and without E3 breath holds.
// title and detail label each text for people choosing what to record again; the first variant of a text names it.
export function narrationEntries(lang:Lang):NarrationEntry[]{
 const authored=[...moods,...['wired','heavy','steady'].map(fallback)].flatMap(mood=>mood.options);
 const standalone=exerciseIds.map((id):Option=>({id,slot:'Quick',exerciseIds:[id]}));
 const options=[...authored,...authored.map(option=>({...option,textOf:undefined})),...standalone];
 const preview=translate(lang,'settings.previewText');
 const entries=new Map<string,NarrationEntry>([[preview,{text:preview,title:translate(lang,'studio.previewItem'),detail:preview}]]);
 const intro=translate(lang,'narration.intro');
 for(const option of options)for(let exerciseIndex=0;exerciseIndex<Math.max(1,option.exerciseIds.length);exerciseIndex++)for(const holds of [false,true]){
  const text=narrationFor({option,exerciseIndex,holds,lang});
  if(entries.has(text))continue;
  const at=text.indexOf(intro),title=at>0?text.slice(0,at).trim():'',detail=at>=0?text.slice(at+intro.length).trim():text;
  entries.set(text,{text,title:title||detail||text,detail:title?detail:''});
 }
 return [...entries.values()];
}
// Short timer cues (src/cues.ts), labelled for the recording list. A cue that matches a narration word for word is listed once.
export function recordingEntries(lang:Lang):NarrationEntry[]{
 const entries=narrationEntries(lang),known=new Set(entries.map(entry=>entry.text));
 return [...entries,...cueTextsFor(lang).filter(text=>!known.has(text)).map(text=>({text,title:translate(lang,'studio.cueItem',{text}),detail:''}))];
}
// Everything npm run audio:generate records: the full narrations, then the cues. Adding texts never renames existing files.
export const allNarrations=(lang:Lang)=>recordingEntries(lang).map(entry=>entry.text);
