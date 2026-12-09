import {readDailyDoses,type DailyTimelineSeries} from "./daily-timeline";
import {canonicalTreatmentUnit} from "./treatment-exposure";

export function activeEffectGroups(series:readonly DailyTimelineSeries[],time:number){
  return series.flatMap(s=>{
    const rows=readDailyDoses(s,time,"effects").filter(r=>{
      const w=r.window;
      if(!w||w.observedAt?.length||w.schematic?.provenance==="exemplo_visual")return false;
      const end=w.endRange?.[1]??w.end??w.schematic?.points.at(-1)?.[0];
      return end!=null&&r.minutes>=(w.onsetRange?.[0]??w.onset)&&r.minutes<end&&(r.fraction===null||r.fraction>0);
    });
    if(!rows.length)return [];
    const peakRow=rows.reduce((a,b)=>(b.fraction??-1)>(a.fraction??-1)?b:a);
    const w=peakRow.window!;
    const peak=w.peakRange??(w.peak!=null?[w.peak,w.plateauEnd??w.peak]:null);
    const totals=new Map<string,number>();
    let uncertain=false;
    for(const {dose} of rows){
      const value=Number(String(dose.amount).replace(",","."));
      const unit=canonicalTreatmentUnit(dose.unit);
      if(dose.is_unknown_dose||dose.is_dose_estimate||!unit||!Number.isFinite(value)||value<=0){uncertain=true;continue;}
      totals.set(unit,(totals.get(unit)??0)+value);
    }
    return [{series:s,rows,peakRow,peakTimes:peak?[...new Set(peak.map(m=>peakRow.at+m*60000))]:[],total:[...totals].map(([u,v])=>v.toLocaleString("pt-BR",{maximumFractionDigits:6})+" "+u).concat(uncertain?["quantidade incerta"]:[]).join(" + ")}];
  });
}
