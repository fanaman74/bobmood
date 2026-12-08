// Developer tool for built-in narration. Run through npm (vite-node resolves the app's TypeScript imports):
//   npm run audio:generate -- [--lang fr] [--dry-run] [--force] [--prune]
//   npm run audio:voices -- --model <id>
//   npm run audio:samples -- [--lang nl]
// The OpenRouter key is read only from OPENROUTER_API_KEY (environment or the gitignored .env) and is never printed or written.
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,unlinkSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {allNarrations} from '../src/narration';
import {audioKey,type AudioManifest} from '../src/audioKey';
import {isLang,langs,type Lang} from '../src/i18n/translate';
import {buildManifest,describePlan,findModel,modelIds,modelsUrl,planLanguage,pool,pruneSelection,sampleName,synthesize,voiceFor,voiceLists,type AudioConfig,type LanguagePlan} from './audio-lib';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const audioDir=join(root,'public','audio'),samplesDir=join(root,'audio-samples');
const samples:Record<Lang,string>={
 en:'Take a slow breath in, and let it go at your own pace. There is nothing to fix right now; just notice how you feel.',
 fr:'Inspire lentement, puis laisse l’air repartir à ton rythme. Il n’y a rien à réparer maintenant, remarque simplement ce que tu ressens.',
 nl:'Adem rustig in en laat de lucht in je eigen tempo weer los. Je hoeft nu niets op te lossen; merk gewoon op hoe je je voelt.'
};
const args=process.argv.slice(2),command=args[0];
const flag=(name:string)=>args.includes('--'+name);
const fail=(message:string):never=>{console.error('✗ '+message);process.exit(1);};
function option(name:string){
 const spaced=args.indexOf('--'+name),prefix=`--${name}=`;
 const joined=args.find(arg=>arg.startsWith(prefix));
 if(spaced===-1&&joined===undefined)return;
 const value=spaced===-1?joined!.slice(prefix.length):args[spaced+1];
 if(!value||value.startsWith('--'))return fail(`--${name} requires a value.`);
 return value;
}
function apiKey(required=true){
 try{process.loadEnvFile(join(root,'.env'));}catch{}
 const key=process.env.OPENROUTER_API_KEY?.trim();
 if(!key&&required)fail('OPENROUTER_API_KEY is not set. Add OPENROUTER_API_KEY=... to a .env file in the repo root (it is gitignored) or export it in your shell.');
 return key??'';
}
function config():AudioConfig{
 try{return JSON.parse(readFileSync(join(root,'audio.config.json'),'utf8'));}catch(error){return fail('Could not read audio.config.json: '+(error as Error).message);}
}
function selectedLangs(){
 const pick=option('lang');
 if(pick!==undefined&&!isLang(pick))fail(`--lang must be one of ${langs.join(', ')}.`);
 return pick?[pick as Lang]:langs;
}
const mp3s=(lang:Lang)=>{const dir=join(audioDir,lang);return existsSync(dir)?readdirSync(dir).filter(file=>file.endsWith('.mp3')):[];};
function writeAtomic(path:string,data:Uint8Array|string){
 mkdirSync(dirname(path),{recursive:true});
 const temp=`${path}.${process.pid}.tmp`;
 try{writeFileSync(temp,data);renameSync(temp,path);}catch(error){rmSync(temp,{force:true});throw error;}
}
function readManifest(path:string):AudioManifest['languages']{
 if(!existsSync(path))return {};
 const manifest=JSON.parse(readFileSync(path,'utf8'));
 if(manifest.version!==1||!manifest.languages||typeof manifest.languages!=='object')throw Error('Unsupported audio manifest.');
 return manifest.languages;
}
async function generate(){
 const dry=flag('dry-run'),force=flag('force'),prune=flag('prune'),settings=config(),chosen=selectedLangs();
 const manifestPath=join(audioDir,'manifest.json'),previous=readManifest(manifestPath);
 const active:LanguagePlan[]=[];
 for(const lang of chosen){
  const voice=voiceFor(settings,lang);
  if(!voice){const texts=allNarrations(lang);if(chosen.includes(lang))console.log(`- ${lang}: skipped (${texts.length} narrations, ${texts.reduce((sum,text)=>sum+text.trim().length,0)} characters once configured) — no model/voice set in audio.config.json (languages.${lang}). Pick one with npm run audio:voices and npm run audio:samples.`);continue;}
  active.push(planLanguage(lang,voice,allNarrations(lang),mp3s(lang),force,previous[lang]));
 }
 for(const plan of active)console.log(describePlan(plan,prune));
 const total=active.reduce((sum,plan)=>sum+plan.generateCharacters,0);
 console.log(`\nTotal: ${active.reduce((sum,plan)=>sum+plan.generate.length,0)} file(s), ${total} characters to send to OpenRouter.`);
 if(dry){console.log('Dry run: nothing was requested or written.');return;}
 if(!active.length)return;
 const jobs=active.flatMap(plan=>plan.generate.map(entry=>({plan,entry})));
 const key=jobs.length?apiKey():'';
 let done=0;
 const failures=await pool(jobs,2,async({plan,entry})=>{
  const audio=await synthesize(entry.text,plan.config,key);
  // Regenerating an existing recording must never replace a file served with immutable caching.
  const file=force?createHash('sha256').update(audioKey(plan.lang,plan.config,entry.text)).update(audio).digest('hex').slice(0,14)+'.mp3':entry.file;
  const path=join(audioDir,plan.lang,file);
  if(!existsSync(path))writeAtomic(path,audio);
  entry.file=file;
  console.log(`  ✓ [${++done}/${jobs.length}] ${plan.lang}/${entry.file} (${Math.round(audio.length/1024)} KB)`);
 });
 for(const {item,error} of failures)console.error(`  ✗ ${item.plan.lang}/${item.entry.file}: ${(error as Error).message}`);
 const manifest=buildManifest(active,(lang,file)=>existsSync(join(audioDir,lang,file)));
 manifest.languages={...previous,...manifest.languages};
 writeAtomic(manifestPath,JSON.stringify(manifest,null,1)+'\n');
 if(prune)for(const plan of active){
  const stale=pruneSelection(mp3s(plan.lang),new Set(plan.entries.map(entry=>entry.file)));
  for(const file of stale){unlinkSync(join(audioDir,plan.lang,file));console.log(`  - removed ${plan.lang}/${file}`);}
 }
 const listed=Object.values(manifest.languages).reduce((sum,entry)=>sum+Object.keys(entry!.files).length,0);
 console.log(`\nWrote public/audio/manifest.json (${listed} recordings). Commit public/audio so the deployed app ships them.`);
 if(failures.length)fail(`${failures.length} recording(s) failed; run the command again to retry only those.`);
}
async function voices(){
 const model=option('model'),key=apiKey(false);
 const response=await fetch(modelsUrl,{headers:key?{Authorization:'Bearer '+key}:{},signal:AbortSignal.timeout(30000)}).catch(error=>fail('Could not reach OpenRouter: '+error.message));
 if(!response.ok)fail(`OpenRouter returned HTTP ${response.status} for the speech model catalog.`);
 const catalog=await response.json().catch(()=>fail('The speech model catalog was not JSON.'));
 if(!model){
  const ids=modelIds(catalog);
  if(!ids.length){console.log(JSON.stringify(catalog,null,2));return;}
  console.log('Speech models (pass one with --model <id>):\n'+ids.map(id=>'  '+id).join('\n'));return;
 }
 const entry=findModel(catalog,model);
 if(!entry)return fail(`Model "${model}" is not in the catalog. Available: ${modelIds(catalog).join(', ')||'(none parsed — run without --model to see the raw catalog)'}`);
 const lists=voiceLists(entry);
 if(!lists.length){console.log(`No voice list found in the expected places; raw catalog entry for ${model}:\n`+JSON.stringify(entry,null,2));return;}
 console.log(`${model}`);
 for(const [path,list] of lists){
  console.log(`\n${path} (${list.length}):`);
  for(const voice of list)console.log('  '+(typeof voice==='string'?voice:voice&&typeof voice==='object'?[(voice as Record<string,unknown>).id??(voice as Record<string,unknown>).voice_id??(voice as Record<string,unknown>).name,...Object.entries(voice).filter(([k])=>!['id','voice_id','name'].includes(k)).map(([k,v])=>`${k}=${typeof v==='string'?v:JSON.stringify(v)}`)].join('  '):JSON.stringify(voice)));
 }
 const rest=Object.fromEntries(Object.entries(entry).filter(([key])=>!/voice/i.test(key)));
 console.log('\nOther fields:\n'+JSON.stringify(rest,null,2));
}
async function makeSamples(){
 const settings=config(),chosen=selectedLangs(),list=(settings.samples??[]).filter(sample=>chosen.includes(sample.lang));
 const ready=list.filter(sample=>{
  if(!isLang(sample.lang)||!sample.model?.trim()){console.log(`- skipped a sample entry without a valid lang/model: ${JSON.stringify(sample)}`);return false;}
  if(!sample.voice?.trim()){console.log(`- skipped ${sample.lang} · ${sample.model}: no voice set (find one with npm run audio:voices -- --model ${sample.model})`);return false;}
  return true;
 });
 if(!ready.length){console.log('No sample entries with a voice to generate.');return;}
 const key=apiKey();
 const failures=await pool(ready,2,async sample=>{
  const audio=await synthesize(samples[sample.lang],{model:sample.model.trim(),voice:sample.voice.trim(),...sample.speed!==undefined&&{speed:sample.speed},...sample.instructions?.trim()&&{instructions:sample.instructions.trim()}},key);
  writeAtomic(join(samplesDir,sampleName(sample)),audio);
  console.log(`  ✓ audio-samples/${sampleName(sample)}`);
 });
 for(const {item,error} of failures)console.error(`  ✗ ${item.lang} · ${item.model} · ${item.voice}: ${(error as Error).message}`);
 if(failures.length)fail(`${failures.length} sample(s) failed.`);
}
const commands:Record<string,()=>Promise<void>>={generate,voices,samples:makeSamples};
if(!commands[command])fail('Usage: audio.ts generate|voices|samples [flags]');
await commands[command]().catch(error=>fail((error as Error).message));
