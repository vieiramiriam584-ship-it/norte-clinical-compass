/** Timeline framing is a DISPLAY choice, not a claim of clinical effect duration.
 * All timestamps are absolute milliseconds; do not derive patient PK from UI defaults.
 */
export type CurveWindowMode = "evolucao" | "janela" | "residual";
export interface CurveViewportEvent {
  administeredMs: number;
  clinicalEndMs?: number | null;
  pkTailEndMs?: number | null;
}
export interface CurveViewport {
  startMs: number;
  endMs: number;
  mode: CurveWindowMode;
  limited: boolean;
}
const H=3_600_000;
const DAY=24*H;
const finite=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n);
export function planCurveViewport(
 events:CurveViewportEvent[],
 referenceMs:number,
 mode:CurveWindowMode,
 settings:{hours?:number;endMs?:number|null;maxHours?:number}={}
):CurveViewport {
 const valid=events.filter(e=>finite(e.administeredMs)&&e.administeredMs<=referenceMs);
 const hours=Number.isFinite(settings.hours)&&Number(settings.hours)>0?Math.min(24*90,Number(settings.hours)):12;
 if(mode==="janela") {
  const end=finite(settings.endMs)?settings.endMs:referenceMs+2*H;
  return {startMs:end-hours*H,endMs:end,mode,limited:false};
 }
 if(!valid.length)return {startMs:referenceMs-2*H,endMs:referenceMs+10*H,mode,limited:false};
 const earliest=Math.min(...valid.map(e=>e.administeredMs));
 const last=Math.max(...valid.map(e=>e.administeredMs));
 const reference=referenceMs;
 // A narrow clinical window is not replaced by a 4x half-life residual tail.
 const clinical=valid.map(e=>e.clinicalEndMs).filter(finite);
 const residual=valid.map(e=>e.pkTailEndMs).filter(finite);
 const maxHours=settings.maxHours??(mode==="residual"?24*21:72);
 const leftPadding=Math.max(5*60_000,Math.min(25*60_000,(last-earliest)*0.03));
 const start=earliest-leftPadding;
 const clinicalHorizon=clinical.length?Math.max(...clinical):last+12*H;
 const desired=mode==="residual"
  ? Math.max(reference+H,clinicalHorizon,...residual,last+3*H)
  : Math.max(reference+H,clinicalHorizon+Math.min(H,Math.max(10*60_000,(clinicalHorizon-start)*0.05)),last+2*H);
 const cap=start+Math.max(3,maxHours)*H;
 const end=Math.max(start+90*60_000,Math.min(desired,cap));
 return {startMs:start,endMs:end,mode,limited:desired>cap};
}
export interface TimedCurve {
 startMs:number;
 onset:number;
 peakEnd:number;
 offsetEnd:number;
 intensity:number;
}
export function temporalEnvelopeAt(
 curves:TimedCurve[],tMs:number,valueAt:(curve:TimedCurve,tMs:number)=>number
):number {
 // Max envelope describes temporal CONTINUITY only. It is not dose additivity, Emax, or predicted response.
 return curves.reduce((maximum,curve)=>{
  const n=valueAt(curve,tMs);
  return Number.isFinite(n)?Math.max(maximum,Math.max(0,n)):maximum;
 },0);
}
