import {defaultSettings,migrateSpeech,type Store,type Session} from './engine';
import {LocalizedError,detectLang,isLang} from './i18n/translate';
import {clearRecordings} from './recordings';
const keyName='bobmood-device-key', dataName='bobmood-encrypted-v1';
let memory:Store|undefined;
let queue=Promise.resolve();
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const base64=(b:Uint8Array)=>btoa(Array.from(b,c=>String.fromCharCode(c)).join(''));
const empty=():Store=>({settings:{...structuredClone(defaultSettings),language:detectLang()},sessions:[]});
async function deviceKey(){
 const stored=window.localStorage.getItem(keyName);
 const raw=stored?bytes(stored):crypto.getRandomValues(new Uint8Array(32));
 if(!stored)window.localStorage.setItem(keyName,base64(raw));
 return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
async function seal(data:unknown,key:CryptoKey){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data)));
 return {iv:base64(iv),body:base64(new Uint8Array(body))};
}
async function open(data:{iv:string;body:string},key:CryptoKey){
 const value=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(data.iv)},key,bytes(data.body));
 return JSON.parse(new TextDecoder().decode(value));
}
export async function read():Promise<Store>{
 if(!globalThis.crypto?.subtle)return memory??empty();
 const value=window.localStorage.getItem(dataName);
 if(!value)return empty();
 const stored:Store=await open(JSON.parse(value),await deviceKey());
 const settings={...structuredClone(defaultSettings),...stored.settings,speech:migrateSpeech(stored.settings?.speech)};
 if(!isLang(stored.settings?.language))settings.language=detectLang();
 return {...stored,settings};
}
export async function save(value:Store){
 if(!globalThis.crypto?.subtle){memory=value;return;}
 const snapshot=structuredClone(value);
 const work=queue.then(async()=>{window.localStorage.setItem(dataName,JSON.stringify(await seal(snapshot,await deviceKey())));});
 queue=work.catch(()=>{});
 return work;
}
// Also removes the recordings made in Settings, so nothing generated with this device's key stays behind.
export async function erase(){
 const work=queue.then(async()=>{memory=undefined;window.localStorage.removeItem(dataName);window.localStorage.removeItem(keyName);await clearRecordings();});
 queue=work.catch(()=>{});
 return work;
}
async function backupKey(phrase:string,salt:Uint8Array<ArrayBuffer>){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(phrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function validateSessions(data:unknown):Session[]{
 const required=['id','moodId','quadrant','optionChosen','optionTitle','timestamp','timeOfDay'];
 if(!Array.isArray(data)||!data.every(s=>s&&typeof s==='object'&&required.every(k=>typeof s[k]==='string')&&Array.isArray(s.optionsOffered)&&s.optionsOffered.every((v:unknown)=>typeof v==='string')&&['wired','heavy','lively','calm'].includes(s.quadrant)&&['beforeScore','afterScore','benefit'].every(k=>Number.isFinite(s[k]))&&typeof s.finished==='boolean'&&Number.isFinite(Date.parse(s.timestamp))))throw new LocalizedError('error.sessionFormat');
 return data;
}
export async function importSessions(file:File,current:Session[]){
 if(file.size>5*1024*1024)throw new LocalizedError('error.fileSize');
 let payload;
 try{payload=JSON.parse(await file.text());}catch{throw new LocalizedError('error.fileJson');}
 if(payload?.version!==1)throw new LocalizedError('error.fileVersion');
 return mergeSessions(current,validateSessions(payload.sessions));
}
const mergeSessions=(remote:Session[],local:Session[])=>[...new Map([...remote,...local].map(s=>[s.id,s])).values()].sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
async function decryptBackup(response:Response,phrase:string):Promise<Session[]>{
 const payload=await response.json();
 if(payload.version!==1)throw new LocalizedError('error.backupVersion');
 return validateSessions(await open(payload,await backupKey(phrase,bytes(payload.salt))));
}
export async function sync(url:string,phrase:string,sessions:Session[],upload:boolean){
 if(!globalThis.crypto?.subtle)throw new LocalizedError('error.secure');
 if(phrase.length<12)throw new LocalizedError('error.passphrase');
 let endpoint:URL;
 try{endpoint=new URL(url);}catch{throw new LocalizedError('error.backupUrl');}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw new LocalizedError('error.backupUrl');
 const request={cache:'no-store' as const,signal:AbortSignal.timeout(12000)};
 const response=await fetch(endpoint,request);
 if(!response.ok&&!(upload&&response.status===404))throw new LocalizedError('error.backupStatus',{status:response.status});
 const remote=response.ok?await decryptBackup(response,phrase):[];
 const merged=mergeSessions(remote,sessions);
 if(!upload)return merged;
 const etag=response.headers.get('etag');
 if(response.ok&&(!etag||etag.startsWith('W/')))throw new LocalizedError('error.etag');
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const payload={version:1,salt:base64(salt),...await seal(merged,await backupKey(phrase,salt))};
 const headers:Record<string,string>={'Content-Type':'application/json'};
 if(etag)headers['If-Match']=etag;else headers['If-None-Match']='*';
 const uploaded=await fetch(endpoint,{...request,method:'PUT',headers,body:JSON.stringify(payload)});
 if(!uploaded.ok)throw uploaded.status===412?new LocalizedError('error.conflict'):new LocalizedError('error.uploadStatus',{status:uploaded.status});
 return merged;
}
