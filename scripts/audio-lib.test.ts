// @vitest-environment node
import {readFileSync} from 'node:fs';
import {describe,expect,it,vi} from 'vitest';
import {audioKey,recordingPath,textKey} from '../src/audioKey';
import {allNarrations,narrationEntries} from '../src/narration';
import {cueTextsFor} from '../src/cues';
import {buildManifest,maxInput,planLanguage,pool,pruneSelection,requestBody,sampleName,speechUrl,synthesize,voiceFor,type AudioConfig} from './audio-lib';

const voice={model:'mistralai/voxtral-mini-tts-2603',voice:'fr_marie_neutral'};
const mp3=()=>Uint8Array.from([0x49,0x44,0x33,3,0,0,0,0,0,0]);
const audio=(bytes:Uint8Array<ArrayBuffer>=mp3(),type='audio/mpeg')=>new Response(bytes,{headers:{'Content-Type':type}});
const noWait=()=>Promise.resolve();

describe('audio.config.json',()=>{
 const config:AudioConfig=JSON.parse(readFileSync(new URL('../audio.config.json',import.meta.url),'utf8'));
 it('configures English and French and keeps Dutch unset until a voice is chosen by ear',()=>{
  expect(voiceFor(config,'en')?.voice).toBe('en_paul_neutral');
  expect(voiceFor(config,'fr')?.voice).toBe('fr_marie_neutral');
  expect(config.languages.nl).toBeNull();
  expect(voiceFor(config,'nl')).toBeUndefined();
 });
 it('treats placeholders as unset and rejects malformed optional fields',()=>{
  expect(voiceFor({languages:{nl:{model:'m/x',voice:' '}},samples:[]},'nl')).toBeUndefined();
  expect(()=>voiceFor({languages:{fr:{...voice,speed:-1}},samples:[]},'fr')).toThrow(/speed/);
  expect(voiceFor({languages:{fr:{...voice,instructions:'  '}},samples:[]},'fr')).toEqual(voice);
 });
});

describe('planning',()=>{
 it('generates only missing files, forces all with --force, and names files by words and voice',()=>{
  const texts=['Breathe in.','Breathe out.',' Breathe in. '];
  const present=audioKey('fr',voice,'Breathe in.')+'.mp3';
  const plan=planLanguage('fr',voice,texts,[present,'0123456789abcd.mp3','notes.mp3']);
  expect(plan.entries.map(entry=>entry.text)).toEqual(['Breathe in.','Breathe out.']);
  expect(plan.generate.map(entry=>entry.text)).toEqual(['Breathe out.']);
  expect(plan.generateCharacters).toBe('Breathe out.'.length);
  expect(plan.prune).toEqual(['0123456789abcd.mp3']);
  expect(planLanguage('fr',voice,texts,[present],true).generate).toHaveLength(2);
  expect(audioKey('fr',{...voice,voice:'fr_other'},'Breathe in.')).not.toBe(audioKey('fr',voice,'Breathe in.'));
  expect(audioKey('fr',voice,'Breathe in.')).toMatch(/^[0-9a-f]{14}$/);
 });
 it('refuses a narration over the 2400 character limit, and real narrations fit',()=>{
  expect(()=>planLanguage('en',voice,['a'.repeat(maxInput+1)],[])).toThrow(/2400/);
  for(const lang of ['en','fr','nl'] as const)expect(Math.max(...allNarrations(lang).map(text=>text.length))).toBeLessThanOrEqual(maxInput);
 });
 it('plans the full narrations unchanged and then the timer cues (65 recordings per language)',()=>{
  for(const lang of ['en','fr','nl'] as const){
   const narrations=narrationEntries(lang).map(entry=>entry.text),texts=allNarrations(lang);
   expect(texts.slice(0,narrations.length)).toEqual(narrations);
   expect(texts.slice(narrations.length)).toEqual(cueTextsFor(lang));
   expect(planLanguage(lang,voice,texts,[]).entries).toHaveLength(65);
  }
  const before=planLanguage('fr',voice,narrationEntries('fr').map(entry=>entry.text),[]).entries;
  expect(planLanguage('fr',voice,allNarrations('fr'),[]).entries.slice(0,before.length)).toEqual(before);
 });
 it('reuses the manifest’s revised filename only when the voice settings and file still match',()=>{
  const text='Breathe in.',file='0123456789abcd.mp3';
  const previous={...voice,files:{[textKey(text)]:file}};
  expect(planLanguage('fr',voice,[text],[file],false,previous).generate).toEqual([]);
  expect(planLanguage('fr',voice,[text],[],false,previous).generate).toHaveLength(1);
  expect(planLanguage('fr',{...voice,speed:.9},[text],[file],false,previous).generate).toHaveLength(1);
 });
 it('only prunes names this tool writes',()=>{
  expect(pruneSelection(['0123456789abcd.mp3','abcdef01234567.mp3','mine.mp3','../0123456789abcd.mp3','0123456789abcd.mp3.tmp','0123456789ABCD.mp3'],new Set(['abcdef01234567.mp3']))).toEqual(['0123456789abcd.mp3']);
 });
 it('keeps other languages in the manifest and lists only files that exist',()=>{
  const fr=planLanguage('fr',voice,['Inspire.','Expire.'],[]);
  const en=planLanguage('en',{model:'m/en',voice:'en_v'},['Breathe.'],[]);
  const missing=fr.entries[1].file;
  const manifest=buildManifest([en,fr],(_lang,file)=>file!==missing);
  expect(Object.keys(manifest.languages)).toEqual(['en','fr']);
  expect(manifest.languages.fr!.files).toEqual({[textKey('Inspire.')]:fr.entries[0].file});
  expect(manifest.languages.fr).toMatchObject(voice);
  expect(recordingPath(manifest,'fr','Inspire.')).toBe('/audio/fr/'+fr.entries[0].file);
  expect(recordingPath(manifest,'fr','Expire.')).toBeUndefined();
  expect(recordingPath({version:1,languages:{fr:{...voice,files:{[textKey('x')]:'../../secret.mp3'}}}},'fr','x')).toBeUndefined();
 });
});

describe('synthesize (mocked OpenRouter)',()=>{
 it('posts the configured voice as MP3 and returns the bytes',async()=>{
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>audio());
  const bytes=await synthesize('Inspire.',{...voice,speed:.9},'sk-or-test-key',{fetcher,wait:noWait});
  expect(bytes).toEqual(mp3());
  const [url,init]=fetcher.mock.calls[0];
  expect(url).toBe(speechUrl);
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer sk-or-test-key');
  expect(JSON.parse(init.body as string)).toEqual({model:voice.model,input:'Inspire.',voice:voice.voice,response_format:'mp3',speed:.9});
  expect(requestBody({...voice,instructions:'Calm'},'x')).toMatchObject({instructions:'Calm'});
 });
 it('retries rate limits, server errors and network failures with backoff',async()=>{
  const waits:number[]=[];
  const fetcher=vi.fn().mockResolvedValueOnce(new Response('{"error":{"message":"slow down"}}',{status:429})).mockRejectedValueOnce(new TypeError('socket hang up')).mockResolvedValueOnce(new Response('',{status:502})).mockResolvedValueOnce(audio());
  expect(await synthesize('x',voice,'k',{fetcher,wait:async ms=>{waits.push(ms);}})).toEqual(mp3());
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(waits).toEqual([1000,2000,4000]);
 });
 it('gives up after the last attempt and does not retry client errors',async()=>{
  const busy=vi.fn(async()=>new Response('',{status:503}));
  await expect(synthesize('x',voice,'k',{fetcher:busy,attempts:3,wait:noWait})).rejects.toThrow('HTTP 503');
  expect(busy).toHaveBeenCalledTimes(3);
  const bad=vi.fn(async()=>new Response('{"error":{"message":"Unknown voice"}}',{status:400}));
  await expect(synthesize('x',voice,'sk-or-secret',{fetcher:bad,wait:noWait})).rejects.toThrow('HTTP 400: Unknown voice');
  expect(bad).toHaveBeenCalledTimes(1);
 });
 it('rejects non-audio content types and bytes that are not MP3, never echoing the key',async()=>{
  const json=vi.fn(async()=>new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}}));
  const error=await synthesize('x',voice,'sk-or-secret',{fetcher:json,wait:noWait}).then(()=>Error('resolved'),(e:Error)=>e);
  expect(error.message).toMatch(/expected audio/);
  expect(error.message).not.toContain('sk-or-secret');
  await expect(synthesize('x',voice,'k',{fetcher:async()=>audio(Uint8Array.from([0x52,0x49,0x46,0x46,0,0]),'audio/wav'),wait:noWait})).rejects.toThrow(/not an MP3/);
 });
});

describe('helpers',()=>{
 it('runs a bounded pool and collects every failure',async()=>{
  let active=0,peak=0;
  const failures=await pool([1,2,3,4,5],2,async n=>{active++;peak=Math.max(peak,active);await new Promise(done=>setTimeout(done,1));active--;if(n%2===0)throw Error('even');});
  expect(peak).toBe(2);
  expect(failures.map(failure=>failure.item)).toEqual([2,4]);
 });
 it('keeps sample file names inside the samples folder',()=>{
  expect(sampleName({lang:'nl',model:'google/gemini-2.5-flash-tts',voice:'../Kore'})).toBe('nl-google_gemini-2.5-flash-tts-.._Kore.mp3');
  expect(sampleName({lang:'nl',model:'a/b',voice:'../x'})).not.toContain('/');
 });
});
