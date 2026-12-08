import {useEffect,useRef,useState} from 'react';
import {useT} from './i18n';

const recording='/assets/meadow-ambience.mp3';

export function MeadowSound({active}:{active:boolean}){
 const {t}=useT();
 const audio=useRef<HTMLAudioElement>(null);
 const requested=useRef(false);
 const playVersion=useRef(0);
 const [on,setOn]=useState(false);
 const [error,setError]=useState(false);

 function pause(player:HTMLAudioElement){
  playVersion.current++;
  player.muted=true;
  player.pause();
 }

 function unavailable(player:HTMLAudioElement){
  if(!requested.current)return;
  requested.current=false;
  pause(player);
  setOn(false);
  setError(true);
 }

 function play(player:HTMLAudioElement){
  const attempt=++playVersion.current;
  player.muted=false;
  void player.play().catch(()=>{
   if(playVersion.current===attempt)unavailable(player);
  });
 }

 useEffect(()=>{
  const player=audio.current;
  if(!player||!requested.current)return;
  if(!active)pause(player);
  else if(player.paused)play(player);
 },[active]);

 useEffect(()=>{
  const player=audio.current;
  return ()=>{
   requested.current=false;
   if(player&&player.getAttribute('src'))pause(player);
  };
 },[]);

 function toggle(){
  const player=audio.current;
  if(!player)return;
  setError(false);
  if(requested.current){
   requested.current=false;
   setOn(false);
   pause(player);
   return;
  }
  requested.current=true;
  setOn(true);
  if(!player.getAttribute('src'))player.src=recording;
  else if(player.error)player.load();
  if(active)play(player);
 }

 return <>
  <audio ref={audio} muted={!on} loop preload="none" aria-hidden="true" onError={event=>unavailable(event.currentTarget)}/>
  {error&&<p className="meadow-sound-status" role="status">{t('sound.unavailable')}</p>}
  <button type="button" className="meadow-control" aria-pressed={on} aria-label={t('sound.label')} onClick={toggle}>
   <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 5 6 9H3v6h3l5 4V5Z"/>
    {on?<path d="M15 9a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10"/>:<path d="m16 10 5 5m0-5-5 5"/>}
   </svg>
   {t(on?'sound.on':'sound.off')}
  </button>
 </>;
}