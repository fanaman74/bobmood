export const exercises = {
 E1:['Cyclic sighing','1–5 min','Moderate','Balban et al., 2023',60,['Breathe in gently through your nose.','Take a small second inhale.','Let the air out slowly through your mouth.']],
 E2:['Slow paced breathing','5–10 min','Moderate','Fincham et al., 2023',300,['Breathe in gently for four seconds.','Let your breath out slowly over six seconds.']],
 E3:['Box breathing','3–5 min','Moderate','Balban et al., 2023',180,['Follow the pacer at a comfortable pace. You can choose a version without breath holds.']],
 E4:['Name it','30 sec','Emerging','Lieberman et al., 2007',30,['Try putting one word to the feeling.']],
 E5:['5-4-3-2-1 grounding','2–3 min','Emerging','Clinical grounding practice',120,['Name five things you can see.','Name four things you can touch.','Name three things you can hear.','Name two things you can smell.','Name one thing you can taste.']],
 E6:['Progressive muscle relaxation','10–15 min','Strong','Manzoni et al., 2008',600,['Feet and toes','Calves','Thighs','Hands','Forearms','Upper arms','Shoulders','Jaw','Face']],
 E7:['Body scan / yoga nidra','10–20 min','Moderate for sleep','Datta et al., 2021',600,['Get comfortable. Keep your eyes open if that feels better.','Notice your feet and legs against the surface beneath you.','Shift your attention to your hands, arms, and shoulders.','Notice your face, then let your attention settle on your whole body.']],
 E8:['Self-compassion break','3–5 min','Strong','Self-compassion meta-analysis, 2023',180,['Acknowledge what’s here. “This is hard right now.”','Remember that other people have felt something like this, too.','Offer yourself one kind sentence you can believe.']],
 E9:['Loving-kindness','5–10 min','Moderate','Hutcherson et al., 2008',300,['Offer yourself a warm wish, such as “May I have a little ease.”','Offer a warm wish to someone close to you.','Offer a warm wish to someone you don’t know well.']],
 E10:['One tiny step','2 min to plan','Strong','Ekers et al., 2014',120,['Choose one small, doable action that matters or might feel good.','Pick a version you can start in the next ten minutes.']],
 E11:['Short walk or movement','10 min','Strong','Noetel et al., 2024',600,['Walk somewhere comfortable, stretch gently, or move to a song. Choose a pace that feels manageable.']],
 E12:['Worry parking','2 min','Moderate','Dippel et al., 2023',120,['Write down the worry in a few words.','Choose a 15–30 minute window later to return to it if you want to.']],
 E13:['Savour the good','2–5 min','Moderate','Savouring meta-analysis, 2026',30,['Think of a good moment. Spend a little longer with what you saw, heard, or felt.','If you prefer, write down three good things.']],
 E14:['Out-of-bed reset','As needed','Strong','AASM brief behavioural treatment for insomnia',0,['If you have been awake for around 20 minutes, get up and keep the light dim.','Do something quiet and return to bed when you feel sleepy.']],
 E15:['Calm time-out','10–20 min','Moderate','Kjærvik and Bushman, 2024',600,['Step away from what triggered the anger if you can do so safely.','Do something quiet and give yourself a few minutes before deciding what to do next.']]
} as const;

export type ExerciseId = keyof typeof exercises;
export type Zone = 'wired'|'heavy'|'lively'|'calm';
export type Slot = 'Quick'|'Deeper'|'Do something';
export type Option = {id:string;slot:Slot;title:string;exerciseIds:ExerciseId[];lengthLabel:string;customInstruction?:string;seconds?:number};
export type Mood = {id:string;title:string;example:string;phrases:string[];zone:Zone;options:Option[];avoid:ExerciseId[];low?:boolean;sleep?:boolean;panic?:boolean};
const option = (slot:Slot,ids:ExerciseId[],lengthLabel:string,title?:string,customInstruction?:string,seconds?:number):Option => ({
 id:ids.join('-')+'-'+slot,slot,exerciseIds:ids,lengthLabel,title:title??exercises[ids[0]][0],customInstruction,seconds
});
const quick = (ids:ExerciseId[],len:string,title?:string,note?:string,sec?:number)=>option('Quick',ids,len,title,note,sec);
const deeper = (ids:ExerciseId[],len:string,title?:string,note?:string,sec?:number)=>option('Deeper',ids,len,title,note,sec);
const action = (ids:ExerciseId[],len:string,title?:string,note?:string)=>option('Do something',ids,len,title,note);
export const moods:Mood[] = [
 {id:'anxious_worried',title:'Anxious',example:'Worried or on edge',phrases:['anxious','worried','on edge','nervous','what if'],zone:'wired',avoid:['E3'],options:[quick(['E1'],'1–3 min',undefined,undefined,60),deeper(['E2','E6'],'5–15 min','Slow breathing or muscle relaxation'),action(['E12'],'2 min')]},
 {id:'panicky_overwhelmed',title:'Panicky',example:'Overwhelmed right now',phrases:['panicky','overwhelmed','can’t breathe',"can't breathe",'heart racing','too much'],zone:'wired',panic:true,avoid:['E3','E7'],options:[quick(['E5'],'2–3 min'),deeper(['E1'],'1 min at a time','Cyclic sighing in short rounds',undefined,60),action([],'A moment','Feet on the floor','Sit somewhere safe, feel your feet on the floor, and sip cold water if you have it.')]},
 {id:'stressed_under_pressure',title:'Stressed',example:'Under pressure',phrases:['stressed','under pressure','swamped','deadline'],zone:'wired',avoid:[],options:[quick(['E1'],'1–3 min'),deeper(['E6'],'10–15 min'),action(['E10'],'2 min','Pick the smallest next task','Choose one small part of what needs doing.')]},
 {id:'angry_frustrated',title:'Angry',example:'Frustrated or annoyed',phrases:['angry','frustrated','furious','annoyed','unfair'],zone:'wired',avoid:[],options:[quick(['E2'],'2–3 min','Breathe out slowly',undefined,120),deeper(['E15','E6'],'10–20 min','Calm time-out or muscle relaxation'),action(['E4'],'30 sec','Name it, then step away')]},
 {id:'racing_thoughts_ruminating',title:'Racing thoughts',example:'Going round in circles',phrases:['racing thoughts','ruminating','round in circles','stop thinking'],zone:'wired',avoid:[],options:[quick(['E5'],'2–3 min'),deeper(['E11'],'10 min','Take a short walk'),action(['E12'],'2 min')]},
 {id:'restless_bored_irritable',title:'Restless',example:'Bored, antsy, or irritable',phrases:['restless','bored','irritable','antsy','settle','meh'],zone:'wired',avoid:['E7'],options:[quick(['E1'],'1–3 min'),deeper(['E11'],'10 min'),action(['E10'],'2 min')]},
 {id:'cant_sleep',title:'Can’t sleep',example:'Wide awake',phrases:["can't sleep",'can’t sleep','wide awake','fall asleep','insomnia'],zone:'wired',sleep:true,avoid:['E3'],options:[quick(['E2'],'2–3 min','Slow breathing without holds',undefined,120),deeper(['E7'],'10–15 min'),action(['E14','E12'],'As needed','Out-of-bed reset or worry parking')]},
 {id:'sad_low',title:'Sad',example:'Low or blue',phrases:['sad','low','down','blue'],zone:'heavy',low:true,avoid:['E7','E13'],options:[quick(['E8'],'3 min'),deeper(['E11'],'10 min'),action(['E10'],'2 min')]},
 {id:'lonely',title:'Lonely',example:'Feeling alone',phrases:['lonely','alone','nobody gets it'],zone:'heavy',low:true,avoid:['E7'],options:[quick(['E8'],'3 min'),deeper(['E9'],'5–10 min'),action(['E10'],'2 min','Message someone','Think of one person you could send a short message to.')]},
 {id:'tired_drained',title:'Tired',example:'Drained or low on energy',phrases:['tired','drained','exhausted','no energy'],zone:'heavy',avoid:['E1','E3'],options:[quick(['E11'],'2 min','Gentle stretch','Choose a stretch that feels easy.',120),deeper(['E7'],'10–15 min',undefined,'If you have room to rest.'),action(['E10'],'2 min','One tiny step','Try a glass of water or a little daylight if that feels doable.')]},
 {id:'numb_flat_disconnected',title:'Numb',example:'Flat or disconnected',phrases:['numb','flat','disconnected','feel nothing','zoned out','unreal'],zone:'heavy',low:true,avoid:['E7'],options:[quick(['E5'],'2–3 min'),deeper(['E11'],'10 min'),action(['E10'],'2 min','One small pleasant thing')]},
 {id:'self_critical_guilty_ashamed',title:'Self-critical',example:'Guilty or ashamed',phrases:['self-critical','guilty','ashamed','useless','messed up'],zone:'heavy',low:true,avoid:['E7'],options:[quick(['E4'],'30 sec'),deeper(['E8'],'5 min',undefined,undefined,300),action([],'2 min','Write one kind sentence','Imagine a friend was in your position. Write one sentence you might say to them.')]},
 {id:'grieving',title:'Grieving',example:'Missing someone',phrases:['grieving','grief','miss them','since they died'],zone:'heavy',low:true,avoid:['E7','E13'],options:[quick(['E4'],'30 sec','Name the feeling'),deeper(['E8'],'5 min',undefined,undefined,300),action(['E11'],'As able','Take a walk or reach out','Try a gentle walk or reach out to someone who knew them.')]},
 {id:'calm_content',title:'Calm',example:'Content or at ease',phrases:['calm','content','peaceful','relaxed','steady','fine','okay'],zone:'calm',avoid:[],options:[quick(['E13'],'2–3 min'),deeper(['E2'],'5–10 min'),action([],'1 min','Note one good thing','What’s one thing that went well today?')]},
 {id:'happy_excited',title:'Happy',example:'Excited or proud',phrases:['happy','excited','proud','great','buzzing','good news'],zone:'lively',avoid:[],options:[quick(['E13'],'2–3 min'),deeper(['E9'],'5–10 min'),action([],'A moment','Share the good news','Is there someone you’d enjoy telling?')]}
];
export const zoneLabels:Record<Zone,string>={wired:'Wired & unpleasant',heavy:'Heavy & unpleasant',lively:'Lively & pleasant',calm:'Calm & pleasant'};
export const pools:Record<Zone,ExerciseId[]>={wired:['E1','E2','E3','E5','E6','E12','E15'],heavy:['E4','E7','E8','E9','E10','E11'],lively:['E13','E9'],calm:['E13','E2']};
export function fallback(activation:string):Mood {
 const wired=activation==='wired';
 const ids:ExerciseId[]=wired?['E1','E2','E5']:activation==='heavy'?['E8','E11','E10']:['E4','E1','E11'];
 return {id:'mixed_'+activation,title:'Mixed or unsure',example:'Finding words takes time',phrases:[],zone:wired?'wired':'heavy',avoid:['E7'],options:[quick([ids[0]],exercises[ids[0]][1]),deeper([ids[1]],exercises[ids[1]][1]),action([ids[2]],exercises[ids[2]][1])]};
}
export const sources = [
 'Balban et al. (2023), Brief structured respiration practices enhance mood and reduce physiological arousal',
 'Fincham et al. (2023), Effect of breathwork on stress and mental health',
 'Lieberman et al. (2007), Putting feelings into words',
 'Manzoni et al. (2008), Relaxation training for anxiety',
 'Self-compassion interventions for depression, anxiety and stress (2023), meta-analysis',
 'Hutcherson et al. (2008), Loving-kindness meditation increases social connectedness',
 'Ekers et al. (2014), Behavioural activation for depression',
 'Noetel et al. (2024), Effect of exercise for depression',
 'Dippel et al. (2023), Worry postponement',
 'Savouring interventions (2026), meta-analysis',
 'AASM, Brief behavioral treatment for insomnia fact sheet',
 'Datta et al. (2021), Yoga nidra and sleep',
 'Kjærvik and Bushman (2024), Anger and arousal',
 'Goldberg et al. (2022), Meditation-related adverse effects',
 'Russell (1980), A circumplex model of affect',
 'Zelfmoordlijn 1813 and local emergency services'
];
