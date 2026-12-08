import {describe,expect,it} from 'vitest';
import {en} from './i18n/en';
import {fr} from './i18n/fr';
import {nl} from './i18n/nl';
import {content,matchingMood,sessionTitle} from './i18n/content';
import {fallback,moods,type Option} from './data';
import {defaultSettings,noHolds,rank,type Session} from './engine';
import {allNarrations,narrationFor} from './narration';
import {langs,LocalizedError,errorText} from './i18n/translate';
// Flatten nested content into path → string so dictionaries and content compare the same way.
const leaves=(value:unknown,path=''):[string,string][]=>typeof value==='string'?[[path,value]]:Array.isArray(value)?value.flatMap((v,i)=>leaves(v,path+'['+i+']')):Object.entries(value as object).flatMap(([k,v])=>leaves(v,path?path+'.'+k:k));
const holes=(text:string)=>[...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(',');
const withoutPhrases=(lang:'en'|'fr'|'nl')=>({...content(lang),moods:Object.fromEntries(Object.entries(content(lang).moods).map(([id,m])=>[id,{...m,phrases:[]}]))});
describe.each([['fr',fr],['nl',nl]] as const)('%s translations',(lang,dict)=>{
 it('has every dictionary key with a non-empty value and matching placeholders',()=>{
  const source=new Map(leaves(en)),target=new Map(leaves(dict));
  expect([...target.keys()].sort()).toEqual([...source.keys()].sort());
  for(const [key,text] of source){expect(target.get(key)?.trim(),key).toBeTruthy();expect(holes(target.get(key)!),key).toBe(holes(text));}
 });
 it('has every content entry, the same step counts, and phrases for every mood',()=>{
  const source=new Map(leaves(withoutPhrases('en'))),target=new Map(leaves(withoutPhrases(lang)));
  expect([...target.keys()].sort()).toEqual([...source.keys()].sort());
  for(const [key,text] of target){expect(text.trim(),key).toBeTruthy();expect(holes(text),key).toBe(holes(source.get(key)!));}
  for(const mood of Object.values(content(lang).moods))expect(mood.phrases.length).toBeGreaterThan(3);
 });
 it('translates exercise text rather than copying English',()=>{
  const english=Object.values(content('en').exercises).map(e=>e.title);
  Object.values(content(lang).exercises).forEach((exercise,i)=>expect(exercise.title).not.toBe(english[i]));
 });
});
describe('mood matching',()=>{
 it.each([
  ['je suis vraiment angoissée','anxious_worried'],['JE SUIS ANGOISSEE','anxious_worried'],['je suis crevé','tired_drained'],['tellement énervée','angry_frustrated'],['je me sens seule ce soir','lonely'],['j’arrive pas à dormir','cant_sleep'],
  ['ik voel me zo triestig','sad_low'],['ik kan niet slapen','cant_sleep'],['ik geraak niet in slaap','cant_sleep'],['wat ambetant allemaal','angry_frustrated'],['ik ben zo zenuwachtig','anxious_worried'],['ik ben echt gestrest','stressed_under_pressure'],
  ['I feel so anxious','anxious_worried'],["I can't sleep",'cant_sleep']
 ])('matches %s',(text,id)=>expect(matchingMood(text)?.id).toBe(id));
 it('leaves unrelated text unmatched',()=>expect(matchingMood('le chat est sur la table')).toBeUndefined());
});
describe('narration',()=>{
 const samples=():Option[]=>{
  const options=[...moods,...['wired','heavy','steady'].map(fallback)].flatMap(mood=>[
   ...rank(mood,defaultSettings,[]),...rank(mood,{...defaultSettings,hideScan:true,gentle:true,trauma:true,noHolds:true},[])
  ]);
  return [...options,{id:'E3',slot:'Quick',exerciseIds:['E3']},{id:'E6',slot:'Quick',exerciseIds:['E6']}];
 };
 it.each(langs)('covers every narration Player can render in %s',lang=>{
  const all=new Set(allNarrations(lang));
  for(const option of samples())for(let exerciseIndex=0;exerciseIndex<Math.max(1,option.exerciseIds.length);exerciseIndex++)for(const holds of [false,true])for(const canHold of [false,true])
   expect(all.has(narrationFor({option,exerciseIndex,holds,canHold,lang}))).toBe(true);
  expect(all.size).toBeGreaterThan(30);
 });
 it('narrates the whole exercise in the active language',()=>{
  const panic=moods.find(m=>m.id==='panicky_overwhelmed')!;
  const feet=panic.options[2];
  expect(narrationFor({option:feet,lang:'en'})).toBe('Feet on the floor You can keep your eyes open. It is fine to stop at any time. Sit somewhere safe, feel your feet on the floor, and sip cold water if you have it.');
  expect(narrationFor({option:feet,lang:'fr'})).toContain('Les pieds sur le sol');
  expect(narrationFor({option:{id:'E3',slot:'Quick',exerciseIds:['E3']},holds:true,canHold:!noHolds(panic,defaultSettings),lang:'nl'})).toContain('vier seconden rustig in');
  const english=new Set(allNarrations('en'));
  for(const lang of ['fr','nl'] as const){
   const texts=allNarrations(lang);
   expect(texts.length).toBe(english.size);
   for(const text of texts)expect(english.has(text),text).toBe(false);
   for(const exercise of Object.values(content('en').exercises))for(const step of exercise.steps)expect(texts.some(text=>text.includes(step)),step).toBe(false);
  }
 });
});
describe('stored sessions',()=>{
 const session=(o:Partial<Session>)=>({moodId:'stressed_under_pressure',optionChosen:'E10-Do something',optionTitle:'Pick the smallest next task',...o});
 it('shows saved options in the current language by stable id, keeping the saved title as a fallback',()=>{
  expect(sessionTitle('fr',session({}))).toBe('Choisis la plus petite prochaine tâche');
  expect(sessionTitle('nl',session({optionChosen:'E8-Deeper',moodId:'tired_drained'}))).toBe('Zelfcompassiepauze');
  expect(sessionTitle('nl',session({optionChosen:'E1-Quick',moodId:'mixed_wired'}))).toBe('Cyclisch zuchten');
  expect(sessionTitle('fr',session({optionChosen:'unknown',optionTitle:'Old title'}))).toBe('Old title');
 });
 it('translates thrown errors and keeps English messages',()=>{
  const error=new LocalizedError('error.status',{status:500});
  expect(error.message).toBe('Provider returned 500.');
  expect(errorText('nl',error,'settings.syncFailed')).toBe('De provider gaf 500 terug.');
  expect(errorText('fr',new Error('raw'),'settings.syncFailed')).toBe(fr['settings.syncFailed']);
 });
});
