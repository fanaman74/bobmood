import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {cueAt,cuesFor,cueTextsFor,muscleCue,stepAt,stepSeconds} from './cues';
import {forgetManifest} from './AudioGuide';
import {textKey,type AudioManifest} from './audioKey';
import {exerciseIds,fallback,type ExerciseId,type Option} from './data';
import {defaultSettings,defaultSpeech,type SpeechMode} from './engine';
import {LanguageProvider,langs,translate,type Lang} from './i18n';
import {exerciseText} from './i18n/content';
import {Player} from './Player';

const en=(key:Parameters<typeof translate>[1])=>translate('en',key);
const run=(exercise:ExerciseId,seconds:number[],options:Partial<Parameters<typeof cueAt>[2]>={})=>seconds.map(second=>cueAt(exercise,second,{duration:300,lang:'en',...options}));

describe('cue schedule',()=>{
 it('speaks each breathing phase for the first two cycles only, then stays silent',()=>{
  expect(run('E2',[0,1,4,10,14,19,20,24,30])).toEqual([en('pace.in'),undefined,en('pace.out'),en('pace.in'),en('pace.out'),undefined,undefined,undefined,undefined]);
  expect(run('E3',[0,4,8,12,16,28,32],{holds:true})).toEqual([en('pace.in'),en('pace.hold'),en('pace.out'),en('pace.rest'),en('pace.in'),en('pace.rest'),undefined]);
  expect(run('E3',[0,4,8,12,16],{holds:true,canHold:false})).toEqual([en('pace.in'),en('pace.out'),en('pace.in'),en('pace.out'),undefined]);
 });
 it('skips E1’s one-second top-up',()=>{
  expect(run('E1',[0,3,4,10,13,14,20],{duration:60})).toEqual([en('pace.in'),undefined,en('pace.out'),en('pace.in'),undefined,en('pace.out'),undefined]);
  expect(cueTextsFor('en')).not.toContain(en('pace.topup'));
 });
 it('names the muscle group at each 15 second round and says release at second 5',()=>{
  const groups=exerciseText('en','E6').steps;
  expect(run('E6',[0,3,5,10,15,20,135],{duration:600})).toEqual([muscleCue('en',groups[0]),undefined,en('muscle.release'),undefined,muscleCue('en',groups[1]),en('muscle.release'),muscleCue('en',groups[0])]);
  expect(muscleCue('en','Calves')).toBe('Calves. Tense gently for five seconds.');
 });
 it('advances stepwise exercises evenly, at least 20 seconds per step',()=>{
  const steps=exerciseText('en','E5').steps;
  expect(stepSeconds('E5',120,'en')).toBe(24);
  expect(run('E5',[0,12,24,48,96,100],{duration:120})).toEqual([steps[0],undefined,steps[1],steps[2],steps[4],undefined]);
  expect([0,23,24,119].map(second=>stepAt('E5',second,120,'en'))).toEqual([0,0,1,4]);
  expect(stepSeconds('E5',60,'en')).toBe(20);
  expect(run('E5',[20,40,60,80],{duration:60})).toEqual([steps[1],steps[2],en('cue.end'),undefined]);
  expect([stepSeconds('E7',600,'en'),stepSeconds('E8',300,'en'),stepSeconds('E9',300,'en')]).toEqual([150,100,100]);
  expect([stepSeconds('E2',300,'en'),stepSeconds('E10',120,'en'),stepAt('E12',30,120,'en')]).toEqual([0,0,undefined]);
 });
 it('ends every timed exercise with the closing cue, and nothing else for untimed or out-of-range seconds',()=>{
  for(const exercise of ['E1','E2','E6','E7','E11'] as ExerciseId[])expect(cueAt(exercise,300,{duration:300,lang:'nl'})).toBe(translate('nl','cue.end'));
  expect(run('E11',[0,60,150])).toEqual([undefined,undefined,undefined]);
  expect([cueAt('E14',0,{duration:0,lang:'en'}),cueAt('E2',301,{duration:300,lang:'en'}),cueAt(undefined,0,{duration:300,lang:'en'})]).toEqual([undefined,undefined,undefined]);
 });
 it('preloads each exercise’s cues and lists every cue for audio generation',()=>{
  expect(cuesFor('E2',{duration:300,lang:'en'})).toEqual([en('pace.in'),en('pace.out'),en('cue.end')]);
  expect(cuesFor('E8',{duration:30,lang:'en'})).toEqual([...exerciseText('en','E8').steps.slice(0,2),en('cue.end'),exerciseText('en','E8').steps[2]]);
  for(const lang of langs){
   const all=new Set(cueTextsFor(lang));
   expect(all.size).toBe(30);
   for(const exercise of exerciseIds)for(const holds of [false,true])for(const text of cuesFor(exercise,{holds,duration:600,lang}))expect(all.has(text),text).toBe(true);
  }
  const english=new Set(cueTextsFor('en'));
  for(const lang of ['fr','nl'] as Lang[])for(const text of cueTextsFor(lang))expect(english.has(text),text).toBe(false);
 });
});

describe('Player voice cues',()=>{
 const files:Record<string,string>={[en('pace.in')]:'0000000000000a.mp3',[en('pace.out')]:'0000000000000b.mp3',[en('cue.end')]:'0000000000000c.mp3'};
 const manifest:AudioManifest={version:1,languages:{en:{model:'m',voice:'v',files:Object.fromEntries(Object.entries(files).map(([text,file])=>[textKey(text),file]))}}};
 const named=Object.fromEntries(Object.entries(files).map(([text,file])=>['/audio/en/'+file,text]));
 let played:string[],spoken:string[],paused:ReturnType<typeof vi.fn>,cancelled:ReturnType<typeof vi.fn>,fetcher:ReturnType<typeof vi.fn>;
 beforeEach(()=>{
  vi.useFakeTimers({toFake:['setInterval','clearInterval','setTimeout','clearTimeout','Date']});
  forgetManifest();played=[];spoken=[];
  fetcher=vi.fn(async(input:RequestInfo|URL)=>{const url=String(input);return url==='/audio/manifest.json'?Response.json(manifest):named[url]?new Response(Uint8Array.from([0x49,0x44,0x33]),{headers:{'Content-Type':'audio/mpeg'}}):new Response('',{status:404});});
  vi.stubGlobal('fetch',fetcher);
  vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(function(this:HTMLMediaElement){played.push(named[new URL(this.src).pathname]??this.src);return Promise.resolve();});
  paused=vi.fn();vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(paused);
  cancelled=vi.fn();
  vi.stubGlobal('speechSynthesis',{getVoices:()=>[{lang:'en-GB',localService:true}],speak:(u:SpeechSynthesisUtterance)=>spoken.push(u.text),cancel:cancelled});
  vi.stubGlobal('SpeechSynthesisUtterance',class{text:string;voice:unknown;rate=1;lang='';onend:unknown;onerror:unknown;constructor(t:string){this.text=t;}});
 });
 afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
 // One act per 200 ms timer tick, so React renders every second instead of batching a long advance into one update.
 async function tick(ms:number){for(let left=ms;left>=0;left-=200)await act(async()=>{await vi.advanceTimersByTimeAsync(Math.min(200,left));});}
 function show(exercise:ExerciseId,{mode='builtin' as SpeechMode,cues=true,onStop=()=>{},onCues=(_on:boolean)=>{}}={}){
  const option:Option={id:exercise,slot:'Quick',exerciseIds:[exercise]};
  const settings={...structuredClone(defaultSettings),language:'en' as Lang,speech:{...structuredClone(defaultSpeech),mode,cues}};
  render(<LanguageProvider lang="en"><Player option={option} mood={{...fallback('steady'),avoid:[]}} settings={settings} onFinish={()=>{}} onStop={onStop} onCrisis={()=>{}} onCues={onCues}/></LanguageProvider>);
 }
 const start=()=>act(async()=>{fireEvent.click(screen.getByRole('button',{name:en('timer.start')}));await vi.advanceTimersByTimeAsync(50);});

 it('plays Breathe in when E2’s timer starts, then Breathe out at four seconds, each cue cutting off the last',async()=>{
  show('E2');
  await start();
  expect(played).toEqual([en('pace.in')]);
  const pauses=paused.mock.calls.length;
  await tick(4000);
  expect(played).toEqual([en('pace.in'),en('pace.out')]);
  expect(paused.mock.calls.length).toBeGreaterThan(pauses);
  await tick(16000);
  expect(played).toEqual([en('pace.in'),en('pace.out'),en('pace.in'),en('pace.out')]);
  await tick(30000);
  expect(played).toHaveLength(4);
  expect(spoken).toEqual([]);
  expect(fetcher.mock.calls.some(([url])=>String(url).startsWith('/api/'))).toBe(false);
 });
 it('plays the closing cue when the timer completes',async()=>{
  show('E1');
  await start();
  await tick(60000);
  expect(played.at(-1)).toBe(en('cue.end'));
  expect(screen.getByRole('button',{name:en('timer.restart')})).toBeTruthy();
 });
 it('stops cues when the toggle is turned off and remembers the choice',async()=>{
  const onCues=vi.fn();
  show('E2',{onCues});
  await start();
  const pauses=paused.mock.calls.length;
  fireEvent.click(screen.getByRole('checkbox',{name:en('player.cues')}));
  expect(onCues).toHaveBeenCalledWith(false);
  expect(paused.mock.calls.length).toBeGreaterThan(pauses);
  await tick(12000);
  expect(played).toEqual([en('pace.in')]);
 });
 it('stops the audio when the timer is paused or the exercise is stopped',async()=>{
  const onStop=vi.fn();
  show('E2',{onStop});
  await start();
  let pauses=paused.mock.calls.length;
  fireEvent.click(screen.getByRole('button',{name:en('timer.pause')}));
  await tick(0);
  expect(paused.mock.calls.length).toBeGreaterThan(pauses);
  await start();
  await tick(4000);
  expect(played).toEqual([en('pace.in'),en('pace.out')]);
  pauses=paused.mock.calls.length;
  fireEvent.click(screen.getByRole('button',{name:en('player.stop')}));
  expect(onStop).toHaveBeenCalled();
  expect(paused.mock.calls.length).toBeGreaterThan(pauses);
  cleanup();
  await tick(10000);
  expect(played).toHaveLength(2);
 });
 it('auto-advances E5 every 24 seconds and reads each step with the device voice when no clip exists',async()=>{
  const steps=exerciseText('en','E5').steps;
  show('E5');
  await start();
  expect(screen.getByText(translate('en','player.step',{n:1,total:5}))).toBeTruthy();
  expect(spoken).toEqual([steps[0]]);
  await tick(23000);
  expect(screen.getByText(translate('en','player.step',{n:1,total:5}))).toBeTruthy();
  await tick(1000);
  expect(screen.getByText(translate('en','player.step',{n:2,total:5}))).toBeTruthy();
  expect(spoken).toEqual([steps[0],steps[1]]);
  expect(cancelled).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:en('player.next')}));
  await tick(0);
  expect(screen.getByText(translate('en','player.step',{n:3,total:5}))).toBeTruthy();
  expect(spoken.at(-1)).toBe(steps[2]);
 });
 it('stops the long narration when the timer starts, and skips cues while it plays',async()=>{
  show('E2');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:en('audio.listen')}));await vi.advanceTimersByTimeAsync(50);});
  expect(spoken).toHaveLength(1);
  const cancels=cancelled.mock.calls.length;
  await start();
  expect(cancelled.mock.calls.length).toBeGreaterThan(cancels);
  expect(played).toEqual([en('pace.in')]);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:en('audio.listen')}));await vi.advanceTimersByTimeAsync(50);});
  expect(spoken).toHaveLength(2);
  await tick(10000);
  expect(played).toEqual([en('pace.in')]);
 });
 it('uses only the device voice in device mode and offers no cues when speech is off',async()=>{
  show('E2',{mode:'device'});
  await start();
  expect(spoken).toEqual([en('pace.in')]);
  expect(played).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
  cleanup();spoken=[];
  show('E2',{mode:'off'});
  expect(screen.queryByRole('checkbox',{name:en('player.cues')})).toBeNull();
  await start();
  await tick(5000);
  expect([...played,...spoken]).toEqual([]);
 });
 it('falls back to clips, never live audio, in OpenRouter mode',async()=>{
  show('E2',{mode:'openrouter'});
  await start();
  expect(played).toEqual([en('pace.in')]);
  expect(fetcher.mock.calls.some(([url])=>String(url)==='/api/speech')).toBe(false);
 });
});
