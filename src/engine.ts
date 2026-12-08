import {pools,type ExerciseId,type Mood,type Option,type Zone} from './data';
import {detectLang,type Key,type Lang} from './i18n/translate';
export type Country='BE'|'NL'|'FR'|'UK'|'US'|'INTL';
export type Provider='local'|'openrouter'|'deepseek';
export type Remote=Exclude<Provider,'local'>;
export type Credentials={key:string;base:string;model:string};
// builtin: recordings shipped in public/audio (see audio.config.json); openrouter: live generation with the user's key, one voice per language.
export type SpeechMode='off'|'device'|'builtin'|'openrouter';
export type LiveVoice={model:string;voice:string;format?:'wav'};
// cues: short spoken timer cues in Player (src/cues.ts); on by default, ignored when mode is off.
export type SpeechPreferences={mode:SpeechMode;voices:Record<Lang,LiveVoice>;cues:boolean};
export const defaultSpeech:SpeechPreferences={mode:'builtin',voices:{en:{model:'mistralai/voxtral-mini-tts-2603',voice:'en_paul_neutral'},fr:{model:'mistralai/voxtral-mini-tts-2603',voice:'fr_marie_neutral'},nl:{model:'',voice:''}},cues:true};
// Stored speech settings from any version. The old single {model,voice} becomes the English voice (it was English-only).
export function migrateSpeech(stored:unknown):SpeechPreferences{
 const value=(stored&&typeof stored==='object'?stored:{}) as {mode?:unknown;model?:unknown;voice?:unknown;cues?:unknown;voices?:Partial<Record<Lang,Partial<LiveVoice>>>};
 const modes:SpeechMode[]=['off','device','builtin','openrouter'];
 const old=!(value.voices&&typeof value.voices==='object');
 const mode=modes.includes(value.mode as SpeechMode)?value.mode as SpeechMode:defaultSpeech.mode;
 const pick=(voice:Partial<LiveVoice>|undefined,fallback:LiveVoice):LiveVoice=>voice&&typeof voice.model==='string'&&typeof voice.voice==='string'?{model:voice.model,voice:voice.voice,...voice.format==='wav'&&{format:'wav'}}:{...fallback};
 const legacy=typeof value.model==='string'&&typeof value.voice==='string'?{model:value.model,voice:value.voice}:undefined;
 const voices:Partial<Record<Lang,Partial<LiveVoice>>>=!old?value.voices!:legacy?{en:legacy}:{};
 return {mode,voices:{en:pick(voices.en,defaultSpeech.voices.en),fr:pick(voices.fr,defaultSpeech.voices.fr),nl:pick(voices.nl,defaultSpeech.voices.nl)},cues:typeof value.cues==='boolean'?value.cues:defaultSpeech.cues};
}
export type Settings={
 speech:SpeechPreferences; language:Lang;
 provider:Provider; providers:Record<Remote,Credentials>; country:Country;
 trauma:boolean; hideScan:boolean; noHolds:boolean; gentle:boolean;
 doctorNoticeShown:boolean; gpSuggestionShown:boolean; cloud:boolean; cloudUrl:string
};
export const defaultSettings:Settings={
 speech:structuredClone(defaultSpeech),language:detectLang(),provider:'local',country:'BE',trauma:false,hideScan:false,noHolds:false,gentle:false,doctorNoticeShown:false,gpSuggestionShown:false,cloud:false,cloudUrl:'',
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
export const countries:Country[]=['BE','NL','FR','UK','US','INTL'];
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
  return {...option,id:replacement+'-'+option.slot,exerciseIds:ids.length?ids:[replacement],textOf:undefined,seconds:undefined};
 });
 const prev=logs.filter(s=>s.finished&&s.moodId===mood.id);
 const average=(id:string)=>{const values=prev.filter(s=>s.optionChosen===id);return values.length?values.reduce((sum,s)=>sum+s.benefit,0)/values.length:-Infinity;};
 if(prev.length>=3) options.sort((a,b)=>{if(settings.trauma&&(a.slot==='Quick'||b.slot==='Quick'))return Number(b.slot==='Quick')-Number(a.slot==='Quick');return (average(b.id)-average(a.id))||0;});
 if(prev.length>=3&&rng()<.2){
  const tried=new Set([...prev.flatMap(s=>s.optionsOffered.flatMap(id=>id.match(/E\d+/g)??[])),...options.flatMap(o=>o.exerciseIds)]);
  const fresh=pools[mood.zone].filter(id=>!tried.has(id)&&safeExercise(id,mood,settings,true));
  if(fresh.length){const id=fresh[Math.min(fresh.length-1,Math.floor(rng()*fresh.length))]; const index=options.length-1; options[index]={id:id+'-'+options[index].slot,slot:options[index].slot,exerciseIds:[id]};}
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
// title: how to name a session's option; pass a current-language lookup so older sessions saved in another language group together.
export function weekly(sessions:Session[],now=new Date(),title=(s:Session)=>s.optionTitle){
 const from=new Date(now);from.setDate(from.getDate()-6);from.setHours(0,0,0,0);
 const recent=sessions.filter(s=>s.finished&&new Date(s.timestamp)>=from&&new Date(s.timestamp)<=now);
 const results=new Map<string,{sum:number;count:number}>();
 recent.forEach(s=>{const name=title(s);const v=results.get(name)??{sum:0,count:0};v.sum+=s.benefit;v.count++;results.set(name,v);});
 const best=[...results].sort((a,b)=>b[1].sum/b[1].count-a[1].sum/a[1].count)[0];
 return {recent,best:best&&best[1].sum>0?best[0]:undefined};
}
export function pace(exercise:ExerciseId,holdsAllowed:boolean):{label:Key;seconds:number;grow:boolean}[]{
 const part=(label:Key,seconds:number,grow:boolean)=>({label,seconds,grow});
 if(exercise==='E1')return [part('pace.in',3,true),part('pace.topup',1,true),part('pace.out',6,false)];
 if(exercise==='E3'&&holdsAllowed)return [part('pace.in',4,true),part('pace.hold',4,true),part('pace.out',4,false),part('pace.rest',4,false)];
 return [part('pace.in',4,true),part('pace.out',exercise==='E3'?4:6,false)];
}
