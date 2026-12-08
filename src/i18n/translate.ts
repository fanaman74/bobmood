import {en,type Dict} from './en';
import {fr} from './fr';
import {nl} from './nl';
export type Lang='en'|'fr'|'nl';
export type Key=keyof Dict;
export type Params=Record<string,string|number>;
export const langs:Lang[]=['en','fr','nl'];
const dicts:Record<Lang,Dict>={en,fr,nl};
export const isLang=(value:unknown):value is Lang=>langs.includes(value as Lang);
export const detectLang=(value=globalThis.navigator?.language??''):Lang=>{const v=value.toLowerCase();return v.startsWith('fr')?'fr':v.startsWith('nl')?'nl':'en';};
export function translate(lang:Lang,key:Key,params:Params={}){
 const entry:string|{one:string;other:string}=(dicts[lang]??en)[key]??en[key];
 const text=typeof entry==='string'?entry:entry[new Intl.PluralRules(lang).select(Number(params.n))==='one'?'one':'other'];
 return text.replace(/\{(\w+)\}/g,(match,name:string)=>name in params?String(params[name]):match);
}
// An error the UI can show in the active language; its message stays English for logs and tests.
export class LocalizedError extends Error{key:Key;params:Params;constructor(key:Key,params:Params={}){super(translate('en',key,params));this.key=key;this.params=params;}}
export const errorText=(lang:Lang,error:unknown,fallback:Key)=>error instanceof LocalizedError?translate(lang,error.key,error.params):translate(lang,fallback);
// BCP 47 tag for speech recognition and device voices: language from the setting, region from the support country when that pairing is common.
const regions:Record<Lang,string[]>={en:['GB','US'],fr:['FR','BE'],nl:['NL','BE']};
export function speechLocale(lang:Lang,country:string){
 const region=country==='UK'?'GB':country;
 if(regions[lang].includes(region))return lang+'-'+region;
 return lang==='en'?(['US','INTL'].includes(country)?'en-US':'en-GB'):lang==='fr'?'fr-FR':'nl-BE';
}
