import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {AudioGuide,forgetManifest} from './AudioGuide';
import {Settings} from './Settings';
import {audioKey,textKey,type AudioManifest} from './audioKey';
import {defaultSettings,defaultSpeech,type Settings as Preferences} from './engine';
import {LanguageProvider,translate,type Lang} from './i18n';
import {allNarrations,narrationEntries,recordingEntries} from './narration';
import {cueTextsFor} from './cues';
import {testModel} from './providers';
import {clearRecordings,ownRecording,recordingId,recordings,saveRecording} from './recordings';
import {generateRecordings,parseSpeechModels,testSpeechKey} from './speechStudio';
import {erase} from './storage';

const mai={id:'microsoft/mai-voice-2.1-flash',name:'Microsoft AI: MAI-Voice-2.1-Flash',output_modalities:[{type:'speech',supported_parameters:{voice:{type:'enum',values:['en-US-Grant:MAI-Voice-2.1-Flash','nl-NL-Grant:MAI-Voice-2.1-Flash','nl-NL-Harper:MAI-Voice-2.1-Flash','nl-NL-Sander:MAI-Voice-2.1-Flash']},response_format:{type:'enum',values:['mp3','pcm']}}}]};
const gemini={id:'google/gemini-2.5-flash-tts',name:'Google: Gemini 2.5 Flash TTS',output_modalities:[{type:'speech',supported_parameters:{voice:{type:'enum',values:['Kore']},response_format:{type:'enum',values:['pcm','wav']}}}]};
const pcm={id:'heygen/heygen-voice-1',name:'HeyGen voice',output_modalities:[{type:'speech',supported_parameters:{voice:{type:'enum',values:['v']},response_format:{type:'enum',values:['pcm']}}}]};
const open={id:'acme/free-voice',name:'Acme voice',output_modalities:[{type:'speech',supported_parameters:{}}]};
const catalog={data:[mai,gemini,pcm,open]};
const pricing={data:[{id:mai.id,pricing:{prompt:'0.000015',completion:'0'}},{id:gemini.id,pricing:{prompt:'0.0000005',completion:'0.00001'}}]};
const mp3=()=>new Response(Uint8Array.from([0x49,0x44,0x33,3]),{headers:{'Content-Type':'audio/mpeg'}});
const json=(value:unknown,status=200)=>()=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
type Route=(init?:RequestInit)=>Response|Promise<Response>;
function stubFetch(routes:Record<string,Route>){
 const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{const route=routes[String(input)];return route?route(init):new Response('Not found',{status:404});});
 vi.stubGlobal('fetch',fetcher);
 return fetcher;
}
const urls=(fetcher:ReturnType<typeof stubFetch>)=>fetcher.mock.calls.map(([url])=>String(url));
const speechCalls=(fetcher:ReturnType<typeof stubFetch>)=>fetcher.mock.calls.filter(([url])=>String(url)==='/api/speech').map(([,init])=>JSON.parse((init as RequestInit).body as string));
const dutch={model:mai.id,voice:'nl-NL-Sander:MAI-Voice-2.1-Flash'};
const blob=(bytes:number[])=>new Blob([Uint8Array.from(bytes)],{type:'audio/mpeg'});

beforeEach(async()=>{forgetManifest();await clearRecordings();vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=>'blob:narration',revokeObjectURL:()=>{}}));});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('speech catalog',()=>{
 it('lists MP3 and WAV speech models with their voices and per-character price, and drops PCM-only models',()=>{
  const models=parseSpeechModels(catalog,pricing);
  expect(models.map(model=>model.id)).toEqual(['acme/free-voice',gemini.id,mai.id]);
  expect(models.find(model=>model.id===gemini.id)).not.toHaveProperty('price');
  expect(models.find(model=>model.id===gemini.id)?.format).toBe('wav');
  expect(models.find(model=>model.id===mai.id)).toMatchObject({voices:expect.arrayContaining([dutch.voice]),price:0.000015});
  expect(models[0]).toEqual({id:'acme/free-voice',name:'Acme voice',voices:[]});
 });
 it('checks the key without charge before loading the catalog, and reports a rejected key',async()=>{
  const fetcher=stubFetch({'https://openrouter.ai/api/v1/key':json({data:{label:'k'}}),'https://openrouter.ai/api/v1/audio/speech/models':json(catalog),'https://openrouter.ai/api/v1/models?output_modalities=speech':json(pricing)});
  const result=await testSpeechKey(' sk-or-v1-test ');
  expect(urls(fetcher)[0]).toBe('https://openrouter.ai/api/v1/key');
  expect((fetcher.mock.calls[0][1] as RequestInit).headers).toEqual({Authorization:'Bearer sk-or-v1-test'});
  expect(result.models).toHaveLength(3);
  stubFetch({'https://openrouter.ai/api/v1/key':json({error:'no'},401)});
  await expect(testSpeechKey('sk-or-v1-bad')).rejects.toMatchObject({key:'error.auth'});
 });
});

describe('making recordings',()=>{
 const voices={...structuredClone(defaultSpeech.voices),nl:dutch};
 it('keeps at most two requests in flight, saves each success, and leaves the previous recording on failure',async()=>{
  const [a,b,c,d]=allNarrations('nl');
  await saveRecording({id:recordingId('nl',c),lang:'nl',textKey:textKey(c),model:'old/model',voice:'old',created:1,size:2,audio:blob([1,2])});
  let active=0,peak=0;
  stubFetch({'/api/speech':async init=>{
   active++;peak=Math.max(peak,active);await new Promise(done=>setTimeout(done,5));active--;
   return JSON.parse(init!.body as string).input===c?new Response(JSON.stringify({error:'x'}),{status:402}):mp3();
  }});
  const states:string[]=[];
  const result=await generateRecordings({jobs:[a,b,c,d].map(text=>({lang:'nl' as Lang,text})),voices,key:'sk-or-v1-test',update:(_id,state)=>states.push(state.state)});
  expect(peak).toBe(2);
  expect(result.done).toBe(3);
  expect(result.failed.map(job=>job.text)).toEqual([c]);
  const saved=await ownRecording('nl',a);
  expect(saved).toMatchObject({lang:'nl',model:dutch.model,voice:dutch.voice});
  expect(saved).not.toHaveProperty('key');
  expect(JSON.stringify(await recordings().list())).not.toContain('sk-or');
  expect((await ownRecording('nl',c))?.model).toBe('old/model');
  expect(states.filter(state=>state==='failed')).toHaveLength(1);
 });
 it('stops starting new requests once cancelled and keeps what was done',async()=>{
  const texts=allNarrations('nl').slice(0,5),controller=new AbortController();
  const fetcher=stubFetch({'/api/speech':()=>{controller.abort();return mp3();}});
  const result=await generateRecordings({jobs:texts.map(text=>({lang:'nl' as Lang,text})),voices,key:'sk-or-v1-test',concurrency:1,signal:controller.signal,update:()=>{}});
  expect(speechCalls(fetcher)).toHaveLength(1);
  expect(result.done).toBe(0);
  expect(await recordings().list()).toHaveLength(0);
 });
});

describe('playing your own recordings',()=>{
 const voice={model:'mistralai/voxtral-mini-tts-2603',voice:'fr_marie_neutral'},text='Inspire lentement.';
 const manifest:AudioManifest={version:1,languages:{fr:{...voice,files:{[textKey(text)]:audioKey('fr',voice,text)+'.mp3'}}}};
 const guide=(mode:'builtin'|'device')=>{
  render(<LanguageProvider lang="fr"><AudioGuide lang="fr" locale="fr-BE" text={text} config={{...structuredClone(defaultSpeech),mode}} apiKey=""/></LanguageProvider>);
  fireEvent.click(screen.getByRole('button',{name:translate('fr','audio.listen')}));
 };
 it('plays your recording before the shipped one, offline, without any request',async()=>{
  await saveRecording({id:recordingId('fr',text),lang:'fr',textKey:textKey(text),...voice,created:1,size:4,audio:blob([0x49,0x44,0x33,3])});
  const fetcher=stubFetch({'/audio/manifest.json':json(manifest)});
  guide('builtin');
  await waitFor(()=>expect(document.querySelector('audio')?.getAttribute('src')).toBe('blob:narration'));
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('loads the replacement recording on the next play without reopening the guide',async()=>{
  const first=blob([1]),replacement=blob([2]);
  const createUrl=vi.spyOn(URL,'createObjectURL').mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:replacement');
  const info={id:recordingId('fr',text),lang:'fr' as const,textKey:textKey(text),...voice,created:1,size:1};
  await saveRecording({...info,audio:first});
  const fetcher=stubFetch({});
  guide('builtin');
  await waitFor(()=>expect(document.querySelector('audio')?.getAttribute('src')).toBe('blob:first'));
  await saveRecording({...info,audio:replacement});
  fireEvent.click(screen.getByRole('button',{name:translate('fr','audio.listen')}));
  await waitFor(()=>expect(document.querySelector('audio')?.getAttribute('src')).toBe('blob:replacement'));
  expect(createUrl).toHaveBeenLastCalledWith(replacement);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('keeps device mode on the device voice even when you have a recording',async()=>{
  await saveRecording({id:recordingId('fr',text),lang:'fr',textKey:textKey(text),...voice,created:1,size:4,audio:blob([1])});
  const spoken:unknown[]=[];
  vi.stubGlobal('speechSynthesis',{getVoices:()=>[{lang:'fr-BE',localService:true}],speak:(u:unknown)=>spoken.push(u),cancel:()=>{}});
  vi.stubGlobal('SpeechSynthesisUtterance',class{text:string;constructor(t:string){this.text=t;}});
  stubFetch({});
  guide('device');
  expect(spoken).toHaveLength(1);
  expect(document.querySelector('audio')).toBeNull();
 });
 it('removes your recordings when local data is erased',async()=>{
  await saveRecording({id:recordingId('fr',text),lang:'fr',textKey:textKey(text),...voice,created:1,size:1,audio:blob([1])});
  await erase();
  expect(await ownRecording('fr',text)).toBeUndefined();
 });
});

describe('narration labels',()=>{
 it.each(['en','fr','nl'] as Lang[])('labels every narration in %s with a localized title, without changing the list',lang=>{
  const entries=recordingEntries(lang),narrations=narrationEntries(lang);
  expect(entries.map(entry=>entry.text)).toEqual(allNarrations(lang));
  expect(entries.slice(0,narrations.length)).toEqual(narrations);
  expect(entries.slice(narrations.length).map(entry=>entry.text)).toEqual(cueTextsFor(lang));
  expect(entries[0].title).toBe(translate(lang,'studio.previewItem'));
  expect(entries.find(entry=>entry.text===translate(lang,'pace.in'))?.title).toBe(translate(lang,'studio.cueItem',{text:translate(lang,'pace.in')}));
  for(const entry of entries)expect(entry.title.trim()).toBeTruthy();
 });
});

describe('companion model test',()=>{
 it('sends only a neutral prompt and accepts a reasoning-only reply from a reasoning model',async()=>{
  const fetcher=stubFetch({'https://api.deepseek.com/chat/completions':json({model:'deepseek-reasoner',choices:[{message:{content:'',reasoning_content:'The user wants one word.'}}]})});
  const result=await testModel({...defaultSettings.providers.deepseek,key:'deepseek-key',model:'deepseek-reasoner'});
  expect(result.model).toBe('deepseek-reasoner');
  const body=JSON.parse((fetcher.mock.calls[0][1] as RequestInit).body as string);
  expect(body.messages).toEqual([{role:'user',content:'Reply with the single word: ready'}]);
  expect(body).not.toHaveProperty('temperature');
  stubFetch({'https://api.deepseek.com/chat/completions':json({choices:[{message:{content:''}}]})});
  await expect(testModel({...defaultSettings.providers.deepseek,key:'k',model:'deepseek-chat'})).rejects.toMatchObject({key:'error.noReply'});
 });
});

describe('Settings workflow',()=>{
 const routes=(speech:Route=mp3)=>({
  '/audio/manifest.json':json({version:1,languages:{}}),
  'https://openrouter.ai/api/v1/key':json({data:{}}),
  'https://openrouter.ai/api/v1/audio/speech/models':json(catalog),
  'https://openrouter.ai/api/v1/models?output_modalities=speech':json(pricing),
  '/api/speech':speech
 });
 const view=(settings:Preferences,onSave=vi.fn(async()=>{}))=>render(<LanguageProvider lang={settings.language}><Settings data={{settings,sessions:[]}} onSave={onSave} onErase={async()=>{}} onSync={async()=>{}}/></LanguageProvider>);
 it('tests the audio key, lists Dutch voices without choosing one, previews it, and saves it in any playback mode',async()=>{
  const fetcher=stubFetch(routes());
  const onSave=vi.fn(async()=>{});
  view({...structuredClone(defaultSettings),language:'en',speech:{...structuredClone(defaultSpeech),mode:'device'}},onSave);
  fireEvent.change(screen.getByLabelText('OpenRouter API key for audio'),{target:{value:'sk-or-v1-test'}});
  fireEvent.click(screen.getByRole('button',{name:'Test key and list voices'}));
  expect(await screen.findByText(/Key works.*3 speech models/)).toBeTruthy();
  const box=screen.getByRole('group',{name:'OpenRouter voice: Nederlands'});
  fireEvent.change(within(box).getByLabelText('Speech model ID (Nederlands)'),{target:{value:mai.id}});
  const voice=within(box).getByLabelText('Voice ID (Nederlands)') as HTMLSelectElement;
  expect(voice.value).toBe('');
  expect(within(voice).getByRole('group',{name:'Nederlands voices'}).querySelectorAll('option')).toHaveLength(3);
  expect(within(voice).getByRole('option',{name:'Sander (nl-NL)'})).toBeTruthy();
  fireEvent.change(voice,{target:{value:dutch.voice}});
  fireEvent.click(within(box).getByRole('button',{name:'Preview Nederlands voice'}));
  await within(box).findByText(/Sample ready/);
  expect(speechCalls(fetcher)).toEqual([{input:translate('nl','settings.previewText'),...dutch}]);
  fireEvent.click(screen.getByRole('button',{name:'Save settings'}));
  await waitFor(()=>expect(onSave).toHaveBeenCalledWith(expect.objectContaining({speech:expect.objectContaining({mode:'device',voices:expect.objectContaining({nl:dutch})}),providers:expect.objectContaining({openrouter:expect.objectContaining({key:'sk-or-v1-test'})})})));
 });
 it('shows the charge before creating, ignores a double click, reports failures, and retries them',async()=>{
  let fail=true;
  const fetcher=stubFetch(routes(init=>JSON.parse(init!.body as string).input===translate('nl','settings.previewText')&&fail?new Response('{}',{status:429}):mp3()));
  const settings={...structuredClone(defaultSettings),language:'en' as Lang,providers:{...defaultSettings.providers,openrouter:{...defaultSettings.providers.openrouter,key:'sk-or-v1-test'}},speech:{...structuredClone(defaultSpeech),voices:{...structuredClone(defaultSpeech.voices),nl:dutch}}};
  view(settings);
  fireEvent.click(screen.getByRole('button',{name:'Test key and list voices'}));
  await screen.findByText(/Key works/);
  fireEvent.change(screen.getByLabelText('Recordings to show'),{target:{value:'nl'}});
  const list=screen.getByRole('group',{name:'Exercise recordings'});
  const [first,second]=narrationEntries('nl');
  fireEvent.click(within(list).getByRole('checkbox',{name:new RegExp(first.title)}));
  fireEvent.click(within(list).getAllByRole('checkbox',{name:new RegExp(second.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))})[0]);
  const characters=first.text.length+second.text.length;
  expect(screen.getByText(new RegExp(`2 recordings selected · ${characters} characters`))).toBeTruthy();
  expect(screen.getByText(new RegExp('\\$'+(characters*0.000015).toPrecision(2).replace('.','\\.')))).toBeTruthy();
  const create=screen.getByRole('button',{name:'Create 2 recordings'});
  fireEvent.click(create);fireEvent.click(create);
  expect(await screen.findByText('Created 1. 1 failed and kept their previous recording.')).toBeTruthy();
  expect(speechCalls(fetcher)).toHaveLength(2);
  expect(within(list).getByText(translate('en','studio.error.rate'))).toBeTruthy();
  expect(await ownRecording('nl',second.text)).toBeTruthy();
  expect(await ownRecording('nl',first.text)).toBeUndefined();
  fail=false;
  fireEvent.click(screen.getByRole('button',{name:'Retry 1 failed'}));
  expect(await screen.findByText('Created 1 recording. It plays in Built-in recordings mode.')).toBeTruthy();
  expect(speechCalls(fetcher)).toHaveLength(3);
  expect(await ownRecording('nl',first.text)).toBeTruthy();
  expect(within(list).getAllByText('Your recording')).toHaveLength(2);
 });
 it('will not create recordings from unsaved changes',async()=>{
  stubFetch(routes());
  const settings={...structuredClone(defaultSettings),language:'en' as Lang,providers:{...defaultSettings.providers,openrouter:{...defaultSettings.providers.openrouter,key:'sk-or-v1-test'}}};
  view(settings);
  fireEvent.click(screen.getByLabelText(/Select all/));
  fireEvent.change(screen.getByLabelText('Country for support resources'),{target:{value:'NL'}});
  expect(screen.getByText(translate('en','studio.needSave'))).toBeTruthy();
  expect((screen.getByRole('button',{name:/^Create \d+ recordings$/}) as HTMLButtonElement).disabled).toBe(true);
 });
});
