import {exercises,pools,type ExerciseId,type Mood,type Option,type Zone} from './data';
export type Country='BE'|'NL'|'FR'|'UK'|'US'|'INTL';
export type Provider='local'|'openrouter'|'deepseek';
export type Remote=Exclude<Provider,'local'>;
export type Credentials={key:string;base:string;model:string};
export type SpeechPreferences={mode:'off'|'device'|'openrouter';model:string;voice:string};
export const defaultSpeech:SpeechPreferences={mode:'device',model:'mistralai/voxtral-mini-tts-2603',voice:'en_paul_neutral'};
export type Settings={
 speech:SpeechPreferences;
 provider:Provider; providers:Record<Remote,Credentials>; country:Country;
 trauma:boolean; hideScan:boolean; noHolds:boolean; gentle:boolean;
 doctorNoticeShown:boolean; gpSuggestionShown:boolean; cloud:boolean; cloudUrl:string
};
export const defaultSettings:Settings={
 speech:{...defaultSpeech},provider:'local',country:'BE',trauma:false,hideScan:false,noHolds:false,gentle:false,doctorNoticeShown:false,gpSuggestionShown:false,cloud:false,cloudUrl:'',
 providers:{openrouter:{key:'',base:'https://openrouter.ai/api/v1',model:'openai/gpt-4o-mini'},deepseek:{key:'',base:'https://api.deepseek.com',model:'deepseek-chat'}}
};
export type Session={id:string;moodId:string;quadrant:Zone;optionsOffered:string[];optionChosen:string;optionTitle:string;beforeScore:number;afterScore:number;benefit:number;finished:boolean;timestamp:string;timeOfDay:string};
export type Store={settings:Settings;sessions:Session[]};
const flags=[
 /\b(?:suicid\w*|self[- ]?harm|kill (?:myself|him|her|them|someone)|end my life|take my own life|hurt (?:myself|someone|him|her|them)|harm (?:myself|someone|others)|want(?:ing)? to die|wish i (?:was|were) dead|better off without me|no point (?:in )?(?:going on|living)|in immediate danger|don'?t want to (?:live|be alive)|(?:can'?t|cannot) go on|(?:threatening|trying) to kill me|want to disappear forever)\b/i,
 /\b(?:zelfmoord\w*|su[iï]cide\w*|mezelf (?:doden|pijn doen|iets aandoen)|(?:wil|wilt) (?:niet meer leven|dood|sterven)|een einde aan mijn leven|maak er een eind aan|beter af zonder mij|geen zin (?:meer )?om verder te gaan|in direct gevaar|iemand (?:doden|vermoorden|pijn doen))\b/i,
 /\b(?:me suicider|se suicider|suicide|suicidaire|me tuer|me faire du mal|en finir avec la vie|mettre fin [àa] mes jours|veux (?:mourir|crever)|ne veux plus vivre|veux plus vivre|plus envie de vivre|mieux sans moi|aucune raison de continuer|danger imm[ée]diat|tuer quelqu['’]un|faire du mal [àa] quelqu['’]un)\b/i
];
export const crisis=(text:string)=>flags.some(flag=>flag.test(text.normalize('NFKC').replaceAll('’',"'")));
export const countries:Record<Country,string>={BE:'Belgium',NL:'Netherlands',FR:'France',UK:'United Kingdom',US:'United States',INTL:'Other country'};
export const emergency:Partial<Record<Country,string>>={BE:'112',NL:'112',FR:'112',UK:'999',US:'911'};
export const helpLinks:Record<Country,string>={BE:'https://findahelpline.com/countries/be',NL:'https://findahelpline.com/countries/nl',FR:'https://findahelpline.com/countries/fr',UK:'https://findahelpline.com/countries/gb',US:'https://findahelpline.com/countries/us',INTL:'https://findahelpline.com/'};
export const noHolds=(mood:Mood,settings:Settings)=>Boolean(mood.panic||mood.sleep||settings.noHolds||settings.gentle||settings.trauma);
export function safeExercise(id:ExerciseId,mood:Mood,settings:Settings,exploring=false){
 return !mood.avoid.includes(id) && (id!=='E14'||Boolean(mood.sleep))
  && (id!=='E7'||!(settings.hideScan||settings.trauma||settings.gentle||mood.panic))
  && (id!=='E1'||!settings.gentle)
  && (id!=='E3'||!exploring||!noHolds(mood,settings));
}
export function rank(mood:Mood,settings:Settings,logs:Session[],rng=Math.random):Option[]{
 const options=mood.options.map(option=>{
  if(!option.exerciseIds.length)return option;
  const ids=option.exerciseIds.filter(id=>safeExercise(id,mood,settings));
  if(ids.length===option.exerciseIds.length)return option;
  const replacement=ids[0]??(mood.sleep?'E2':mood.zone==='heavy'?'E8':mood.panic?'E5':'E2');
  return {...option,id:replacement+'-'+option.slot,title:exercises[replacement][0],exerciseIds:ids.length?ids:[replacement],lengthLabel:exercises[replacement][1],customInstruction:undefined,seconds:undefined};
 });
 const prev=logs.filter(s=>s.finished&&s.moodId===mood.id);
 const average=(id:string)=>{const values=prev.filter(s=>s.optionChosen===id);return values.length?values.reduce((sum,s)=>sum+s.benefit,0)/values.length:-Infinity;};
 if(prev.length>=3) options.sort((a,b)=>{if(settings.trauma&&(a.slot==='Quick'||b.slot==='Quick'))return Number(b.slot==='Quick')-Number(a.slot==='Quick');return (average(b.id)-average(a.id))||0;});
 if(prev.length>=3&&rng()<.2){
  const tried=new Set([...prev.flatMap(s=>s.optionsOffered.flatMap(id=>id.match(/E\d+/g)??[])),...options.flatMap(o=>o.exerciseIds)]);
  const fresh=pools[mood.zone].filter(id=>!tried.has(id)&&safeExercise(id,mood,settings,true));
  if(fresh.length){const id=fresh[Math.min(fresh.length-1,Math.floor(rng()*fresh.length))]; const index=options.length-1; options[index]={id:id+'-'+options[index].slot,slot:options[index].slot,title:exercises[id][0],exerciseIds:[id],lengthLabel:exercises[id][1]};}
 }
 return options;
}
export const benefit=(zone:Zone,before:number,after:number)=>zone==='calm'||zone==='lively'?after-before:before-after;
export const dateLocal=(d:Date)=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
const lowIds=new Set(['sad_low','lonely','numb_flat_disconnected','self_critical_guilty_ashamed','grieving']);
export function gpCheck(sessions:Session[],now=new Date()){
 const from=new Date(now);from.setDate(from.getDate()-13);from.setHours(0,0,0,0);
 return new Set(sessions.filter(s=>s.finished&&lowIds.has(s.moodId)&&new Date(s.timestamp)>=from&&new Date(s.timestamp)<=now).map(s=>dateLocal(new Date(s.timestamp)))).size>=8;
}
export const id=()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function weekly(sessions:Session[],now=new Date()){
 const from=new Date(now);from.setDate(from.getDate()-6);from.setHours(0,0,0,0);
 const recent=sessions.filter(s=>s.finished&&new Date(s.timestamp)>=from&&new Date(s.timestamp)<=now);
 const results=new Map<string,{sum:number;count:number}>();
 recent.forEach(s=>{const v=results.get(s.optionTitle)??{sum:0,count:0};v.sum+=s.benefit;v.count++;results.set(s.optionTitle,v);});
 const best=[...results].sort((a,b)=>b[1].sum/b[1].count-a[1].sum/a[1].count)[0];
 return {recent,best:best&&best[1].sum>0?best[0]:undefined};
}
export function pace(exercise:ExerciseId,holdsAllowed:boolean):{label:string;seconds:number;grow:boolean}[]{
 const part=(label:string,seconds:number,grow:boolean)=>({label,seconds,grow});
 if(exercise==='E1')return [part('Breathe in',3,true),part('Small top-up',1,true),part('Breathe out',6,false)];
 if(exercise==='E3'&&holdsAllowed)return [part('Breathe in',4,true),part('Hold gently',4,true),part('Breathe out',4,false),part('Rest',4,false)];
 return [part('Breathe in',4,true),part('Breathe out',exercise==='E3'?4:6,false)];
}
