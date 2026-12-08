// Shared by scripts/audio.ts (generation) and AudioGuide (playback) so both sides compute identical keys without async crypto.
import type {Lang} from './i18n/translate';
export type VoiceConfig={model:string;voice:string;speed?:number;instructions?:string};
export type ManifestLanguage={model:string;voice:string;speed?:number;instructions?:string;files:Record<string,string>};
// files: textKey(text) → file name inside /audio/{lang}/.
export type AudioManifest={version:1;languages:Partial<Record<Lang,ManifestLanguage>>};
// cyrb53 (public domain, bryc): 53-bit string hash, rendered as 14 hex characters.
export function cyrb53(text:string,seed=0){
 let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}
 h1=Math.imul(h1^(h1>>>16),2246822507);h1^=Math.imul(h2^(h2>>>13),3266489909);
 h2=Math.imul(h2^(h2>>>16),2246822507);h2^=Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');
}
const clean=(text:string)=>text.normalize('NFC').trim();
// Looks a narration up by its words alone, so the browser needs no voice details.
export const textKey=(text:string)=>cyrb53(clean(text));
// Names the recording: any change to the voice settings or the words gives a new file name (safe to cache forever).
export const audioKey=(lang:Lang,config:VoiceConfig,text:string)=>cyrb53(JSON.stringify([lang,config.model,config.voice,config.speed??null,config.instructions??null,clean(text)]));
export const recordingPath=(manifest:AudioManifest|null|undefined,lang:Lang,text:string)=>{const file=manifest?.languages?.[lang]?.files?.[textKey(text)];return typeof file==='string'&&/^[\w-]+\.mp3$/.test(file)?`/audio/${lang}/${file}`:undefined;};
