import {useEffect,useRef,useState,type RefObject} from 'react';
import type {Meadow} from './meadowScene';
import {MeadowSound} from './MeadowSound';
import {useT} from './i18n';
import './meadow.css';

export function MeadowHero({heading}:{heading:RefObject<HTMLHeadingElement|null>}){
 const {t}=useT();
 const backdrop=useRef<HTMLDivElement>(null);
 const meadow=useRef<Meadow|null>(null);
 const [ready,setReady]=useState(false);
 const [inView,setInView]=useState(true);
 const [foreground,setForeground]=useState(()=>!document.hidden);
 const [motionOverride,setMotionOverride]=useState<boolean>();
 const [prefersStill,setPrefersStill]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false);
 const playing=motionOverride??!prefersStill;

 useEffect(()=>{
  const media=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const onMotion=(event:MediaQueryListEvent)=>{setMotionOverride(undefined);setPrefersStill(event.matches);};
  const onVisibility=()=>setForeground(!document.hidden);
  media?.addEventListener('change',onMotion);
  document.addEventListener('visibilitychange',onVisibility);
  return ()=>{
   media?.removeEventListener('change',onMotion);
   document.removeEventListener('visibilitychange',onVisibility);
  };
 },[]);

 useEffect(()=>{
  const target=backdrop.current;
  if(!target)return;
  let active=true;
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>setInView(entries[0].intersectionRatio>=.04),{threshold:0.04});
  observer?.observe(target);
  if(typeof WebGL2RenderingContext!=='undefined')void import('./meadowScene').then(({createMeadow})=>{
   if(!active)return;
   meadow.current=createMeadow(target,value=>{if(active)setReady(value);});
  }).catch(()=>{});
  return ()=>{
   active=false;
   observer?.disconnect();
   meadow.current?.dispose();
   meadow.current=null;
  };
 },[]);

 useEffect(()=>{
  meadow.current?.setRunning(playing&&inView&&foreground);
 },[playing,ready,inView,foreground]);

 return <section className="meadow-hero" aria-labelledby="meadow-title">
  <div ref={backdrop} className={'meadow-visual'+(ready?' meadow-ready':'')} aria-hidden="true"/>
  <div className="meadow-shade" aria-hidden="true"/>
  <div className="meadow-inner">
   <div className="meadow-copy">
    <h1 id="meadow-title" ref={heading} tabIndex={-1}>{t('page.checkin.title')}</h1>
    <p>{t('page.checkin.intro')}</p>
    <a className="meadow-action" href="#main">{t('meadow.start')}</a>
   </div>
   <div className="meadow-controls">
   <MeadowSound active={inView&&foreground}/>
   {ready&&<button type="button" className="meadow-motion meadow-control" onClick={()=>setMotionOverride(!playing)}>
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{playing?<path d="M9 5v14m6-14v14"/>:<path d="m8 5 11 7-11 7z"/>}</svg>
    {t(playing?'meadow.pause':'meadow.play')}
   </button>}
   </div>
  </div>
 </section>;
}
