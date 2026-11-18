import type {CurveProfile} from "./types";

export interface SubjectiveWindow{
 key:string;label:string;startMin:number;startMax:number;endMin:number;endMax:number;
}
const PHASE_FIELDS=[
 {key:"onset",label:"Onset",min:"effectOnsetMin",max:"effectOnsetMax"},
 {key:"comeup",label:"Come-up",min:"comeUpDurationMin",max:"comeUpDurationMax"},
 {key:"peak",label:"Peak",min:"peakDurationMin",max:"peakDurationMax"},
 {key:"plateau",label:"Platô",min:"plateauDurationMin",max:"plateauDurationMax"},
 {key:"offset",label:"Offset",min:"offsetDurationMin",max:"offsetDurationMax"},
 {key:"after",label:"Efeitos residuais subjetivos",min:"afterEffectsMin",max:"afterEffectsMax"},
] as const;
/** Ranges are intervals, not a joint probability distribution. Do not infer a precise peak time. */
export function subjectiveWindows(profile:CurveProfile):SubjectiveWindow[]{
 const p=profile as unknown as Record<string,unknown>;
 const result:SubjectiveWindow[]=[];
 let min=0,max=0;
 for(const phase of PHASE_FIELDS){
  const lo=p[phase.min],hi=p[phase.max];
  if(typeof lo!=="number"||typeof hi!=="number"||!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi<lo){
   if(phase.key==="plateau"||phase.key==="after")continue;
   break; // Cannot place subsequent stages when an earlier mandatory duration is missing.
  }
  const stage={key:phase.key,label:phase.label,startMin:min,startMax:max,endMin:min+lo,endMax:max+hi};
  result.push(stage);min+=lo;max+=hi;
 }
 return result;
}
export function possibleSubjectivePhases(profile:CurveProfile,elapsedMinutes:number):string[]{
 if(!Number.isFinite(elapsedMinutes)||elapsedMinutes<0)return [];
 return subjectiveWindows(profile).filter(x=>elapsedMinutes>=x.startMin&&elapsedMinutes<=x.endMax).map(x=>x.label);
}
export function sourceDurationConflict(p:CurveProfile):boolean{
 const windows=subjectiveWindows(p),last=windows.filter(x=>x.key!=="after").at(-1);
 const max=p.subjectiveTotalMax;
 return Boolean(last&&max!=null&&last.endMin>max);
}
