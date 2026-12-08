import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {webcrypto} from 'node:crypto';
import {AudioGuide,forgetManifest} from './AudioGuide';
import {audioKey,textKey,type AudioManifest} from './audioKey';
import {defaultSettings,defaultSpeech,migrateSpeech,type SpeechPreferences} from './engine';
import {LanguageProvider,translate,type Lang} from './i18n';
import {erase,read,save} from './storage';

const frVoice={model:'mistralai/voxtral-mini-tts-2603',voice:'fr_marie_neutral'};
const text='Inspire lentement.';
const file=audioKey('fr',frVoice,text)+'.mp3';
const manifest:AudioManifest={version:1,languages:{fr:{...frVoice,files:{[textKey(text)]:file}}}};
const mp3=()=>new Response(Uint8Array.from([0x49,0x44,0x33,3]),{headers:{'Content-Type':'audio/mpeg'}});
let spoken:SpeechSynthesisUtterance[];
function stubBrowser(routes:Record<string,()=>Response>){
 const fetcher=vi.fn(async(input:RequestInfo|URL)=>{const route=routes[String(input)];return route?route():new Response('Not found',{status:404});});
 vi.stubGlobal('fetch',fetcher);
 spoken=[];
 vi.stubGlobal('speechSynthesis',{getVoices:()=>[{lang:'fr-BE',localService:true},{lang:'nl-BE',localService:true},{lang:'en-GB',localService:true}],speak:(u:SpeechSynthesisUtterance)=>spoken.push(u),cancel:()=>{}});
 vi.stubGlobal('SpeechSynthesisUtterance',class{text:string;voice:unknown;rate=1;lang='';onend:unknown;onerror:unknown;constructor(t:string){this.text=t;}});
 return fetcher;
}
function guide(lang:Lang,speech:SpeechPreferences,apiKey='',words=text){
 render(<LanguageProvider lang={lang}><AudioGuide lang={lang} locale={lang+'-BE'} text={words} config={speech} apiKey={apiKey}/></LanguageProvider>);
 fireEvent.click(screen.getByRole('button',{name:translate(lang,'audio.listen')}));
}
const builtin=():SpeechPreferences=>({...structuredClone(defaultSpeech),mode:'builtin'});
beforeEach(()=>{forgetManifest();vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=>'blob:narration',revokeObjectURL:()=>{}}));});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('built-in narration',()=>{
 it('plays the shipped recording without any key or OpenRouter call',async()=>{
  const fetcher=stubBrowser({'/audio/manifest.json':()=>Response.json(manifest),[`/audio/fr/${file}`]:mp3});
  guide('fr',builtin());
  await waitFor(()=>expect(document.querySelector('audio')?.getAttribute('src')).toBe('blob:narration'));
  expect(fetcher.mock.calls.map(([url])=>String(url))).toEqual(['/audio/manifest.json',`/audio/fr/${file}`]);
  expect(spoken).toHaveLength(0);
  expect(screen.queryByRole('status')).toBeNull();
 });
 it('falls back to the localized device voice when no recording exists (Dutch is not configured)',async()=>{
  stubBrowser({'/audio/manifest.json':()=>Response.json(manifest)});
  guide('nl',builtin(),'','Adem rustig in.');
  expect(await screen.findByText(translate('nl','audio.deviceFallback'))).toBeTruthy();
  expect(spoken).toHaveLength(1);
  expect(spoken[0].lang).toBe('nl-BE');
  expect((spoken[0].voice as SpeechSynthesisVoice).lang).toBe('nl-BE');
  expect(document.querySelector('audio')).toBeNull();
 });
 it('falls back to the device voice when the recording or the manifest cannot load',async()=>{
  stubBrowser({'/audio/manifest.json':()=>Response.json(manifest)});
  guide('fr',builtin());
  expect(await screen.findByText(translate('fr','audio.recordingFailed'))).toBeTruthy();
  expect(spoken[0].text).toBe(text);
  cleanup();forgetManifest();
  stubBrowser({});
  guide('fr',builtin());
  expect(await screen.findByText(translate('fr','audio.deviceFallback'))).toBeTruthy();
  expect(spoken).toHaveLength(1);
 });
});

describe('live narration is set per language',()=>{
 it('sends this language’s model and voice to the speech proxy',async()=>{
  const fetcher=stubBrowser({'/api/speech':mp3});
  guide('fr',{...builtin(),mode:'openrouter'},'sk-or-v1-test');
  await waitFor(()=>expect(document.querySelector('audio')).toBeTruthy());
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('/api/speech');
  expect(JSON.parse(init.body as string)).toEqual({input:text,...frVoice});
 });
 it('never calls the proxy for a language without a live voice, and plays the built-in chain instead',async()=>{
  const fetcher=stubBrowser({'/audio/manifest.json':()=>Response.json(manifest)});
  guide('nl',{...builtin(),mode:'openrouter'},'sk-or-v1-test','Adem rustig in.');
  expect(await screen.findByText(translate('nl','audio.liveNeedsVoice',{language:'Nederlands'}))).toBeTruthy();
  expect(fetcher.mock.calls.map(([url])=>String(url))).toEqual(['/audio/manifest.json']);
  expect(spoken).toHaveLength(1);
 });
 it('plays the built-in recording when live mode has no key',async()=>{
  const fetcher=stubBrowser({'/audio/manifest.json':()=>Response.json(manifest),[`/audio/fr/${file}`]:mp3});
  guide('fr',{...builtin(),mode:'openrouter'});
  expect(await screen.findByText(translate('fr','audio.liveNeedsKey'))).toBeTruthy();
  await waitFor(()=>expect(document.querySelector('audio')).toBeTruthy());
  expect(fetcher.mock.calls.some(([url])=>String(url)==='/api/speech')).toBe(false);
 });
});

describe('speech settings migration',()=>{
 it('moves the old single voice to English and preserves device mode',()=>{
  expect(migrateSpeech({mode:'device',model:'mistralai/voxtral-mini-tts-2603',voice:'en_paul_neutral'})).toEqual({...defaultSpeech,mode:'device'});
  const custom=migrateSpeech({mode:'openrouter',model:'google/gemini-2.5-flash-tts',voice:'Kore'});
  expect(custom.mode).toBe('openrouter');
  expect(custom.voices.en).toEqual({model:'google/gemini-2.5-flash-tts',voice:'Kore'});
  expect(custom.voices.fr).toEqual(defaultSpeech.voices.fr);
  expect(custom.voices.nl).toEqual({model:'',voice:''});
  expect(migrateSpeech({mode:'off',model:'a/b',voice:'c'}).mode).toBe('off');
 });
 it('keeps current settings as saved and repairs malformed values',()=>{
  const current:SpeechPreferences={mode:'device',voices:{en:{model:'a/en',voice:'e'},fr:{model:'a/fr',voice:'f'},nl:{model:'a/nl',voice:'n'}},cues:false};
  expect(migrateSpeech(current)).toEqual(current);
  expect(migrateSpeech(undefined)).toEqual(defaultSpeech);
  expect(migrateSpeech({mode:'builtin',cues:'yes'}).cues).toBe(true);
  expect(migrateSpeech({mode:'loud',voices:{fr:{model:3}}})).toEqual(defaultSpeech);
 });
 it('migrates a stored store from the previous version on read',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const legacy={...defaultSettings,speech:{mode:'openrouter',model:'mistralai/voxtral-mini-tts-2603',voice:'en_jane_calm'}};
  await save({settings:legacy as unknown as typeof defaultSettings,sessions:[]});
  const {speech}=(await read()).settings;
  expect(speech.mode).toBe('openrouter');
  expect(speech.voices.en.voice).toBe('en_jane_calm');
  expect(speech.voices.fr.voice).toBe('fr_marie_neutral');
  await erase();
 });
});
