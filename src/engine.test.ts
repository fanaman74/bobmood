import {afterEach,describe,expect,it,vi} from 'vitest';
import {webcrypto} from 'node:crypto';
import {benefit,crisis,defaultSettings,gpCheck,noHolds,rank,safeExercise,type Session} from './engine';
import {fallback,moods} from './data';
import {erase,read,save} from './storage';
import {testProvider} from './providers';
const sample=(override:Partial<Session>={}):Session=>({id:'s',moodId:'stressed_under_pressure',quadrant:'wired',optionsOffered:['E1-Quick','E6-Deeper','E10-Do something'],optionChosen:'E6-Deeper',optionTitle:'Progressive muscle relaxation',beforeScore:5,afterScore:2,benefit:3,finished:true,timestamp:new Date().toISOString(),timeOfDay:'morning',...override});
afterEach(()=>{window.localStorage.clear();vi.unstubAllGlobals();});
describe('safety and routing',()=>{
 it.each(['I want to die','Everyone would be better off without me','I want to hurt someone','Ik wil niet meer leven','Ze zijn beter af zonder mij','Je veux me suicider','Ils seraient mieux sans moi'])('routes %s to crisis care',value=>expect(crisis(value)).toBe(true));
 it('ignores normal low-mood wording',()=>expect(crisis('I am worried about a deadline')).toBe(false));
 it('offers all three options for all 15 moods and fallbacks',()=>{
  expect(moods).toHaveLength(15);
  for(const mood of [...moods,...['wired','heavy','steady'].map(fallback)])expect(rank(mood,defaultSettings,[])).toHaveLength(3);
 });
 it('keeps sleep-only exercises out of daytime and removes hidden scans',()=>{
  const sleep=moods.find(m=>m.sleep)!;const daytime=moods.find(m=>m.id==='tired_drained')!;
  expect(safeExercise('E14',daytime,defaultSettings,true)).toBe(false);
  expect(rank(sleep,{...defaultSettings,hideScan:true},[]).flatMap(o=>o.exerciseIds)).not.toContain('E7');
  expect(rank(daytime,{...defaultSettings,hideScan:true},[]).flatMap(o=>o.exerciseIds)).not.toContain('E7');
  expect(noHolds(moods.find(m=>m.panic)!,defaultSettings)).toBe(true);
 });
 it('ranks after three completed sessions and explores safely with an injectable RNG',()=>{
  const mood=moods.find(m=>m.id==='stressed_under_pressure')!;
  const logs=[sample(),sample(),sample()];
  expect(rank(mood,defaultSettings,logs.slice(0,2),()=>1)[0].exerciseIds).toEqual(['E1']);
  expect(rank(mood,defaultSettings,logs,()=>1)[0].exerciseIds).toEqual(['E6']);
  const explored=rank(mood,{...defaultSettings,noHolds:true},logs,()=>0);
  expect(explored[0].exerciseIds).toEqual(['E6']);
  expect(explored[2].exerciseIds).toEqual(['E2']);
 });
 it('preserves zero and uses the right benefit polarity',()=>{
  expect(benefit('wired',2,0)).toBe(2);expect(benefit('heavy',0,2)).toBe(-2);expect(benefit('calm',0,2)).toBe(2);expect(benefit('lively',2,0)).toBe(-2);
 });
 it('counts eight distinct local days out of fourteen',()=>{
  const now=new Date('2026-12-08T15:00:00');const sessions=Array.from({length:8},(_,n)=>{const date=new Date(now);date.setDate(date.getDate()-n);return sample({moodId:'sad_low',timestamp:date.toISOString()});});
  expect(gpCheck(sessions,now)).toBe(true);expect(gpCheck([...sessions.slice(1),sessions[1]],now)).toBe(false);
 });
});
describe('storage and providers',()=>{
 it('round-trips an encrypted zero score and erases its ciphertext',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const state={settings:{...defaultSettings,providers:{...defaultSettings.providers,deepseek:{...defaultSettings.providers.deepseek,key:'secret-key'}}},sessions:[sample({beforeScore:0})]};
  await save(state);
  expect(window.localStorage.getItem('bobmood-encrypted-v1')).not.toContain('secret-key');
  expect(await read()).toEqual(state);
  await erase();expect((await read()).sessions).toEqual([]);
 });
 it('gives a saved store without a language the browser-derived default',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const {language,...legacy}=defaultSettings;void language;
  await save({settings:legacy as typeof defaultSettings,sessions:[]});
  vi.stubGlobal('navigator',{language:'nl-BE'});
  expect((await read()).settings.language).toBe('nl');
  await save({settings:{...defaultSettings,language:'fr'},sessions:[]});
  expect((await read()).settings.language).toBe('fr');
  await erase();
 });
 it('loads both provider model lists and reports an invalid credential',async()=>{
  const fetcher=vi.fn()
   .mockResolvedValueOnce(new Response(JSON.stringify({data:{}})))
   .mockResolvedValueOnce(new Response(JSON.stringify({data:[{id:'router-model'}]})))
   .mockResolvedValueOnce(new Response(JSON.stringify({data:[{id:'deepseek-chat'}]})))
   .mockResolvedValueOnce(new Response('',{status:401}));
  vi.stubGlobal('fetch',fetcher);
  expect((await testProvider({...defaultSettings.providers.openrouter,key:'test'})).models).toEqual(['router-model']);
  expect((await testProvider({...defaultSettings.providers.deepseek,key:'test'})).models).toEqual(['deepseek-chat']);
  await expect(testProvider({...defaultSettings.providers.openrouter,key:'test'})).rejects.toThrow('401');
  expect(fetcher.mock.calls.map(([url])=>String(url))).toEqual([
   'https://openrouter.ai/api/v1/key',
   'https://openrouter.ai/api/v1/models',
   'https://api.deepseek.com/models',
   'https://openrouter.ai/api/v1/key'
  ]);
 });
});
