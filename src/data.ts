// Structure only: IDs, timings, safety flags, and evidence citations. All user-facing text lives in src/i18n/content/{en,fr,nl}.ts.
export const exercises = {
 E1:{source:'Balban et al., 2023',seconds:60},
 E2:{source:'Fincham et al., 2023',seconds:300},
 E3:{source:'Balban et al., 2023',seconds:180},
 E4:{source:'Lieberman et al., 2007',seconds:30},
 E5:{source:'Clinical grounding practice',seconds:120},
 E6:{source:'Manzoni et al., 2008',seconds:600},
 E7:{source:'Datta et al., 2021',seconds:600},
 E8:{source:'Self-compassion meta-analysis, 2023',seconds:180},
 E9:{source:'Hutcherson et al., 2008',seconds:300},
 E10:{source:'Ekers et al., 2014',seconds:120},
 E11:{source:'Noetel et al., 2024',seconds:600},
 E12:{source:'Dippel et al., 2023',seconds:120},
 E13:{source:'Savouring meta-analysis, 2026',seconds:30},
 E14:{source:'AASM brief behavioural treatment for insomnia',seconds:0},
 E15:{source:'Kjærvik and Bushman, 2024',seconds:600}
} as const;

export type ExerciseId = keyof typeof exercises;
export const exerciseIds=Object.keys(exercises) as ExerciseId[];
export type Zone = 'wired'|'heavy'|'lively'|'calm';
export type Slot = 'Quick'|'Deeper'|'Do something';
export const slots:Slot[]=['Quick','Deeper','Do something'];
export type MoodId='anxious_worried'|'panicky_overwhelmed'|'stressed_under_pressure'|'angry_frustrated'|'racing_thoughts_ruminating'|'restless_bored_irritable'|'cant_sleep'|'sad_low'|'lonely'|'tired_drained'|'numb_flat_disconnected'|'self_critical_guilty_ashamed'|'grieving'|'calm_content'|'happy_excited';
// textOf: the mood whose per-slot title/length/instruction applies; without it the option shows its first exercise's own title and length.
export type Option = {id:string;slot:Slot;exerciseIds:ExerciseId[];seconds?:number;textOf?:MoodId};
export type Mood = {id:string;zone:Zone;options:Option[];avoid:ExerciseId[];low?:boolean;sleep?:boolean;panic?:boolean};
const option = (slot:Slot,ids:ExerciseId[],textOf?:MoodId,seconds?:number):Option => ({id:ids.join('-')+'-'+slot,slot,exerciseIds:ids,seconds,textOf});
type Flags=Pick<Mood,'low'|'sleep'|'panic'>;
const mood=(id:MoodId,zone:Zone,avoid:ExerciseId[],[quick,deeper,action]:ExerciseId[][],[quickSeconds,deeperSeconds]:(number|undefined)[]=[],flags:Flags={}):Mood&{id:MoodId}=>({id,zone,...flags,avoid,options:[option('Quick',quick,id,quickSeconds),option('Deeper',deeper,id,deeperSeconds),option('Do something',action,id)]});
export const moods:(Mood&{id:MoodId})[] = [
 mood('anxious_worried','wired',['E3'],[['E1'],['E2','E6'],['E12']],[60]),
 mood('panicky_overwhelmed','wired',['E3','E7'],[['E5'],['E1'],[]],[undefined,60],{panic:true}),
 mood('stressed_under_pressure','wired',[],[['E1'],['E6'],['E10']]),
 mood('angry_frustrated','wired',[],[['E2'],['E15','E6'],['E4']],[120]),
 mood('racing_thoughts_ruminating','wired',[],[['E5'],['E11'],['E12']]),
 mood('restless_bored_irritable','wired',['E7'],[['E1'],['E11'],['E10']]),
 mood('cant_sleep','wired',['E3'],[['E2'],['E7'],['E14','E12']],[120],{sleep:true}),
 mood('sad_low','heavy',['E7','E13'],[['E8'],['E11'],['E10']],[],{low:true}),
 mood('lonely','heavy',['E7'],[['E8'],['E9'],['E10']],[],{low:true}),
 mood('tired_drained','heavy',['E1','E3'],[['E11'],['E7'],['E10']],[120]),
 mood('numb_flat_disconnected','heavy',['E7'],[['E5'],['E11'],['E10']],[],{low:true}),
 mood('self_critical_guilty_ashamed','heavy',['E7'],[['E4'],['E8'],[]],[undefined,300],{low:true}),
 mood('grieving','heavy',['E7','E13'],[['E4'],['E8'],['E11']],[undefined,300],{low:true}),
 mood('calm_content','calm',[],[['E13'],['E2'],[]]),
 mood('happy_excited','lively',[],[['E13'],['E9'],[]])
];
export const pools:Record<Zone,ExerciseId[]>={wired:['E1','E2','E3','E5','E6','E12','E15'],heavy:['E4','E7','E8','E9','E10','E11'],lively:['E13','E9'],calm:['E13','E2']};
export function fallback(activation:string):Mood {
 const wired=activation==='wired';
 const ids:ExerciseId[]=wired?['E1','E2','E5']:activation==='heavy'?['E8','E11','E10']:['E4','E1','E11'];
 return {id:'mixed_'+activation,zone:wired?'wired':'heavy',avoid:['E7'],options:[option('Quick',[ids[0]]),option('Deeper',[ids[1]]),option('Do something',[ids[2]])]};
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
