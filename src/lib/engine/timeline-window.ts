import type { AppData, DoseLog } from '@/lib/pharma/types';
import { matchCurveProfile } from '@/lib/pharma/curve-engine';
import { subjectiveWindows } from '@/lib/pharma/subjective-timeline';

export interface TimeWindow { start: number; end: number }
const H = 3_600_000;
/** True elapsed time; use the recent event cluster, or all explicitly selected events. */
export function frameExposures(data: AppData, logs: DoseLog[], all = false, now = Date.now()): TimeWindow {
  const valid = logs.filter(l => Number.isFinite(Date.parse(l.at))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  if (!valid.length) return { start: now-H, end: now+H };
  const last = Date.parse(valid.at(-1)?.at ?? '');
  const selected = all ? valid : valid.filter(l=>Date.parse(l.at)>=last-12*H);
  const first = Date.parse(selected[0]?.at ?? '');
  const margin = Math.max(15*60_000, (last-first)*0.12);
  const tails = selected.map(l=>{
    const s=data.substances.find(s=>s.id===l.substanceId);
    const p=s?matchCurveProfile(s,l):null;
    const phases=p?.effectTimelineSource?subjectiveWindows(p):[];
    // Do not treat arbitrary elimination tails as documented effect durations.
    const duration=phases.at(-1)?.endMax ?? p?.effectDurationMax ?? 120;
    return Date.parse(l.at)+Math.min(6*60,duration)*60_000;
  });
  return {start:first-margin,end:Math.max(last+margin,...tails)+margin};
}

export function administrationLabel(log: DoseLog) {
  return `${log.substanceName} · ${log.formulation || 'apresentação não informada'} · ${log.route || 'via não informada'} · ${new Date(log.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}`;
}

export function administrationSummary(logs: DoseLog[]) {
  const canonical=(l:DoseLog)=>l.substanceId || l.substanceName.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const count=new Set(logs.map(canonical)).size;
  return {administrations:logs.length,substances:count,routes:new Set(logs.map(l=>l.route.toLowerCase().trim())).size,
    formulations:new Set(logs.map(l=>l.formulation)).size,pairs:count*(count-1)/2};
}