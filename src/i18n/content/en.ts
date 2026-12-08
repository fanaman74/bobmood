import type {ExerciseId,MoodId,Slot,Zone} from '../../data';
// English source for exercise and mood content. fr.ts and nl.ts are typed as Content (= typeof en), so a missing or extra
// key — including a per-slot title or note that only some options have — fails `tsc`.
export type OptionText={length:string;title?:string;note?:string};
type Shape={
 exercises:Record<ExerciseId,{title:string;length:string;level:string;steps:string[]}>;
 moods:Record<MoodId,{title:string;example:string;phrases:string[];options:Record<Slot,OptionText>}>;
 zones:Record<Zone,string>;slots:Record<Slot,string>;fallback:{title:string;example:string};
};
export const en={
 exercises:{
  E1:{title:'Cyclic sighing',length:'1–5 min',level:'Moderate',steps:['Breathe in gently through your nose.','Take a small second inhale.','Let the air out slowly through your mouth.']},
  E2:{title:'Slow paced breathing',length:'5–10 min',level:'Moderate',steps:['Breathe in gently for four seconds.','Let your breath out slowly over six seconds.']},
  E3:{title:'Box breathing',length:'3–5 min',level:'Moderate',steps:['Follow the pacer at a comfortable pace. You can choose a version without breath holds.']},
  E4:{title:'Name it',length:'30 sec',level:'Emerging',steps:['Try putting one word to the feeling.']},
  E5:{title:'5-4-3-2-1 grounding',length:'2–3 min',level:'Emerging',steps:['Name five things you can see.','Name four things you can touch.','Name three things you can hear.','Name two things you can smell.','Name one thing you can taste.']},
  E6:{title:'Progressive muscle relaxation',length:'10–15 min',level:'Strong',steps:['Feet and toes','Calves','Thighs','Hands','Forearms','Upper arms','Shoulders','Jaw','Face']},
  E7:{title:'Body scan / yoga nidra',length:'10–20 min',level:'Moderate for sleep',steps:['Get comfortable. Keep your eyes open if that feels better.','Notice your feet and legs against the surface beneath you.','Shift your attention to your hands, arms, and shoulders.','Notice your face, then let your attention settle on your whole body.']},
  E8:{title:'Self-compassion break',length:'3–5 min',level:'Strong',steps:['Acknowledge what’s here. “This is hard right now.”','Remember that other people have felt something like this, too.','Offer yourself one kind sentence you can believe.']},
  E9:{title:'Loving-kindness',length:'5–10 min',level:'Moderate',steps:['Offer yourself a warm wish, such as “May I have a little ease.”','Offer a warm wish to someone close to you.','Offer a warm wish to someone you don’t know well.']},
  E10:{title:'One tiny step',length:'2 min to plan',level:'Strong',steps:['Choose one small, doable action that matters or might feel good.','Pick a version you can start in the next ten minutes.']},
  E11:{title:'Short walk or movement',length:'10 min',level:'Strong',steps:['Walk somewhere comfortable, stretch gently, or move to a song. Choose a pace that feels manageable.']},
  E12:{title:'Worry parking',length:'2 min',level:'Moderate',steps:['Write down the worry in a few words.','Choose a 15–30 minute window later to return to it if you want to.']},
  E13:{title:'Savour the good',length:'2–5 min',level:'Moderate',steps:['Think of a good moment. Spend a little longer with what you saw, heard, or felt.','If you prefer, write down three good things.']},
  E14:{title:'Out-of-bed reset',length:'As needed',level:'Strong',steps:['If you have been awake for around 20 minutes, get up and keep the light dim.','Do something quiet and return to bed when you feel sleepy.']},
  E15:{title:'Calm time-out',length:'10–20 min',level:'Moderate',steps:['Step away from what triggered the anger if you can do so safely.','Do something quiet and give yourself a few minutes before deciding what to do next.']}
 },
 moods:{
  anxious_worried:{title:'Anxious',example:'Worried or on edge',phrases:['anxious','worried','on edge','nervous','what if'],options:{Quick:{length:'1–3 min'},Deeper:{length:'5–15 min',title:'Slow breathing or muscle relaxation'},'Do something':{length:'2 min'}}},
  panicky_overwhelmed:{title:'Panicky',example:'Overwhelmed right now',phrases:['panicky','overwhelmed','can’t breathe',"can't breathe",'heart racing','too much'],options:{Quick:{length:'2–3 min'},Deeper:{length:'1 min at a time',title:'Cyclic sighing in short rounds'},'Do something':{length:'A moment',title:'Feet on the floor',note:'Sit somewhere safe, feel your feet on the floor, and sip cold water if you have it.'}}},
  stressed_under_pressure:{title:'Stressed',example:'Under pressure',phrases:['stressed','under pressure','swamped','deadline'],options:{Quick:{length:'1–3 min'},Deeper:{length:'10–15 min'},'Do something':{length:'2 min',title:'Pick the smallest next task',note:'Choose one small part of what needs doing.'}}},
  angry_frustrated:{title:'Angry',example:'Frustrated or annoyed',phrases:['angry','frustrated','furious','annoyed','unfair'],options:{Quick:{length:'2–3 min',title:'Breathe out slowly'},Deeper:{length:'10–20 min',title:'Calm time-out or muscle relaxation'},'Do something':{length:'30 sec',title:'Name it, then step away'}}},
  racing_thoughts_ruminating:{title:'Racing thoughts',example:'Going round in circles',phrases:['racing thoughts','ruminating','round in circles','stop thinking'],options:{Quick:{length:'2–3 min'},Deeper:{length:'10 min',title:'Take a short walk'},'Do something':{length:'2 min'}}},
  restless_bored_irritable:{title:'Restless',example:'Bored, antsy, or irritable',phrases:['restless','bored','irritable','antsy','settle','meh'],options:{Quick:{length:'1–3 min'},Deeper:{length:'10 min'},'Do something':{length:'2 min'}}},
  cant_sleep:{title:'Can’t sleep',example:'Wide awake',phrases:["can't sleep",'can’t sleep','wide awake','fall asleep','insomnia'],options:{Quick:{length:'2–3 min',title:'Slow breathing without holds'},Deeper:{length:'10–15 min'},'Do something':{length:'As needed',title:'Out-of-bed reset or worry parking'}}},
  sad_low:{title:'Sad',example:'Low or blue',phrases:['sad','low','down','blue'],options:{Quick:{length:'3 min'},Deeper:{length:'10 min'},'Do something':{length:'2 min'}}},
  lonely:{title:'Lonely',example:'Feeling alone',phrases:['lonely','alone','nobody gets it'],options:{Quick:{length:'3 min'},Deeper:{length:'5–10 min'},'Do something':{length:'2 min',title:'Message someone',note:'Think of one person you could send a short message to.'}}},
  tired_drained:{title:'Tired',example:'Drained or low on energy',phrases:['tired','drained','exhausted','no energy'],options:{Quick:{length:'2 min',title:'Gentle stretch',note:'Choose a stretch that feels easy.'},Deeper:{length:'10–15 min',note:'If you have room to rest.'},'Do something':{length:'2 min',title:'One tiny step',note:'Try a glass of water or a little daylight if that feels doable.'}}},
  numb_flat_disconnected:{title:'Numb',example:'Flat or disconnected',phrases:['numb','flat','disconnected','feel nothing','zoned out','unreal'],options:{Quick:{length:'2–3 min'},Deeper:{length:'10 min'},'Do something':{length:'2 min',title:'One small pleasant thing'}}},
  self_critical_guilty_ashamed:{title:'Self-critical',example:'Guilty or ashamed',phrases:['self-critical','guilty','ashamed','useless','messed up'],options:{Quick:{length:'30 sec'},Deeper:{length:'5 min'},'Do something':{length:'2 min',title:'Write one kind sentence',note:'Imagine a friend was in your position. Write one sentence you might say to them.'}}},
  grieving:{title:'Grieving',example:'Missing someone',phrases:['grieving','grief','miss them','since they died'],options:{Quick:{length:'30 sec',title:'Name the feeling'},Deeper:{length:'5 min'},'Do something':{length:'As able',title:'Take a walk or reach out',note:'Try a gentle walk or reach out to someone who knew them.'}}},
  calm_content:{title:'Calm',example:'Content or at ease',phrases:['calm','content','peaceful','relaxed','steady','fine','okay'],options:{Quick:{length:'2–3 min'},Deeper:{length:'5–10 min'},'Do something':{length:'1 min',title:'Note one good thing',note:'What’s one thing that went well today?'}}},
  happy_excited:{title:'Happy',example:'Excited or proud',phrases:['happy','excited','proud','great','buzzing','good news'],options:{Quick:{length:'2–3 min'},Deeper:{length:'5–10 min'},'Do something':{length:'A moment',title:'Share the good news',note:'Is there someone you’d enjoy telling?'}}}
 },
 zones:{wired:'Wired & unpleasant',heavy:'Heavy & unpleasant',lively:'Lively & pleasant',calm:'Calm & pleasant'},
 slots:{Quick:'Quick',Deeper:'Deeper','Do something':'Do something'},
 fallback:{title:'Mixed or unsure',example:'Finding words takes time'}
} satisfies Shape;
export type Content=typeof en;
