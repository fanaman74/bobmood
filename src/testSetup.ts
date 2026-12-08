import {beforeEach,vi} from 'vitest';
beforeEach(()=>{
 const items=new Map<string,string>();
 vi.stubGlobal('localStorage',{
  get length(){return items.size;},
  clear:()=>items.clear(),
  key:(index:number)=>[...items.keys()][index]??null,
  getItem:(key:string)=>items.get(key)??null,
  setItem:(key:string,value:string)=>{items.set(key,String(value));},
  removeItem:(key:string)=>{items.delete(key);}
 });
});