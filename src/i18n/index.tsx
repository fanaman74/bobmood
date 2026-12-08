import {createContext,useContext,type ReactNode} from 'react';
import {translate,type Key,type Lang,type Params} from './translate';
export * from './translate';
const Language=createContext<Lang>('en');
export const LanguageProvider=({lang,children}:{lang:Lang;children:ReactNode})=><Language.Provider value={lang}>{children}</Language.Provider>;
export function useT(){const lang=useContext(Language);return {lang,t:(key:Key,params?:Params)=>translate(lang,key,params)};}
