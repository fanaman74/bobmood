// Recordings the visitor made in Settings with their own OpenRouter key. They live only in this browser (IndexedDB),
// one per language and narration text, and play before the shipped recording in Built-in mode. No API key is ever stored here.
// The backend sits behind RecordingStore so a site-wide store (for example an authenticated upload) could replace it later.
import {textKey} from './audioKey';
import type {Lang} from './i18n/translate';
export type RecordingInfo={id:string;lang:Lang;textKey:string;model:string;voice:string;created:number;size:number};
export type Recording=RecordingInfo&{audio:Blob};
export type RecordingStore={get(id:string):Promise<Recording|undefined>;put(recording:Recording):Promise<void>;list():Promise<RecordingInfo[]>;remove(ids:string[]):Promise<void>;clear():Promise<void>};
export const recordingId=(lang:Lang,text:string)=>`${lang}:${textKey(text)}`;
const info=({audio:_audio,...rest}:Recording):RecordingInfo=>rest;

export function memoryStore():RecordingStore{
 const items=new Map<string,Recording>();
 return {
  async get(id){return items.get(id);},
  async put(recording){items.set(recording.id,recording);},
  async list(){return [...items.values()].map(info);},
  async remove(ids){ids.forEach(id=>items.delete(id));},
  async clear(){items.clear();}
 };
}
const dbName='bobmood-recordings',storeName='recordings';
function indexedStore(factory:IDBFactory):RecordingStore{
 let connection:Promise<IDBDatabase>|undefined;
 const open=()=>connection??=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=factory.open(dbName,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName,{keyPath:'id'});};
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=undefined;};resolve(db);};
  request.onerror=()=>{connection=undefined;reject(request.error);};
 });
 async function run<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>|void):Promise<T|undefined>{
  const db=await open();
  return new Promise((resolve,reject)=>{
   const transaction=db.transaction(storeName,mode);
   const request=work(transaction.objectStore(storeName));
   transaction.oncomplete=()=>resolve(request?request.result:undefined);
   transaction.onerror=transaction.onabort=()=>reject(transaction.error);
  });
 }
 return {
  async get(id){return await run<Recording>('readonly',store=>store.get(id))??undefined;},
  async put(recording){await run('readwrite',store=>{store.put(recording);});},
  async list(){return ((await run<Recording[]>('readonly',store=>store.getAll()))??[]).map(info);},
  async remove(ids){await run('readwrite',store=>{ids.forEach(id=>store.delete(id));});},
  async clear(){await run('readwrite',store=>{store.clear();});}
 };
}
let backend:RecordingStore|undefined;
// IndexedDB where the browser has it; otherwise recordings last for this page load only.
export const recordings=()=>backend??=globalThis.indexedDB?indexedStore(globalThis.indexedDB):memoryStore();
export const useRecordingStore=(store:RecordingStore|undefined)=>{backend=store;};
// Never throws: a broken store means "no recording of your own", so playback falls through to the shipped file.
export async function ownRecording(lang:Lang,text:string){try{return await recordings().get(recordingId(lang,text));}catch{return undefined;}}
export async function saveRecording(recording:Recording){
 await recordings().put(recording);
 // Ask once that the browser keep this site's storage under pressure; refusal is fine, the files still work.
 try{void navigator.storage?.persist?.().catch(()=>{});}catch{/* not available */}
}
export const clearRecordings=()=>recordings().clear();
