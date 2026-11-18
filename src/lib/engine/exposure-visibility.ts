/**
 * Visibility is a UX choice, NOT evidence that a past exposure became safe.
 * PK relative-peak curves are not PD effect curves; model-less records are uncertain.
 */
import type {DoseLog,Substance} from "@/lib/pharma/types";
import {estimateCurve,relativeCurveAt} from "@/lib/pharma/curve-engine";

export type ExposureState="current"|"uncertain"|"residual"|"history"|"future";
export interface ExposureVisibility {
  state:ExposureState; relative:number|null; elapsedMinutes:number; hasModel:boolean;
}
export function exposureVisibility(log:DoseLog,substance:Substance|undefined,atMs:number,activeHours=12):ExposureVisibility {
  const time=Date.parse(log.at);
  if(!Number.isFinite(time))return {state:"history",relative:null,elapsedMinutes:NaN,hasModel:false};
  const elapsedMinutes=(atMs-time)/60000;
  if(elapsedMinutes<0)return {state:"future",relative:null,elapsedMinutes,hasModel:false};
  const estimated=substance?estimateCurve(substance,log,atMs):null;
  const relative=estimated?relativeCurveAt(estimated.profile,elapsedMinutes):null;
  const hasModel=Boolean(estimated);
  // 12-hour observation window prevents a week of cached history from flooding the current graph.
  // 30-min just-administered allowance ensures absorption-lag does not hide a new record.
  if(elapsedMinutes<=activeHours*60){
    if(!estimated)return {state:elapsedMinutes<=6*60?"uncertain":"history",relative:null,elapsedMinutes,hasModel};
    if(elapsedMinutes<=30 || (relative!=null&&relative>=0.08))
      return {state:"current",relative,elapsedMinutes,hasModel};
    return {state:"history",relative,elapsedMinutes,hasModel};
  }
  // Residuals are **not** silently discarded; they appear in a separate safety review.
  if(estimated && atMs<=estimated.endMs && relative!=null&&relative>=0.08)
    return {state:"residual",relative,elapsedMinutes,hasModel};
  return {state:"history",relative,elapsedMinutes,hasModel};
}
export function relevantExposures(
 logs:DoseLog[],substances:Substance[],atMs:number,activeHours=12
){
 const subMap=new Map(substances.map(s=>[s.id,s]));
 const analyzed=logs.map(log=>({log,visibility:exposureVisibility(log,subMap.get(log.substanceId||""),atMs,activeHours)}));
 return {
   current:analyzed.filter(x=>x.visibility.state==="current"||x.visibility.state==="uncertain"),
   residual:analyzed.filter(x=>x.visibility.state==="residual"),
   history:analyzed.filter(x=>x.visibility.state==="history"),
   future:analyzed.filter(x=>x.visibility.state==="future"),
 };
}
