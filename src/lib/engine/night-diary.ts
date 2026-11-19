import type {CheckinRow,DoseRow,EffectRow} from "@/lib/db/workspace";

export const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export function localDay(d:Date){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
}
export function previousDay(day:string){
  const d=new Date(day+"T12:00:00");d.setDate(d.getDate()-1);return localDay(d);
}
export const displayDay=(s:string)=>s.split("-").reverse().join("/");
export function nightsFrom(checks:CheckinRow[]){
  const map=new Map<string,{day:string;row:CheckinRow;s:Record<string,unknown>}>();
  for(const row of [...checks].sort((a,b)=>a.at.localeCompare(b.at))){
    const s=object(row.sleep);
    if(s.diary!=="night"&&(row.kind!=="basal"||![s.hours,s.awakenings,s.latencyMinutes,s.bedtime,s.waking].some(v=>v!=null&&v!=="")))continue;
    const day=typeof s.wakeDate==="string"?s.wakeDate:localDay(new Date(row.at));
    if(s.diary==="night"||map.get(day)?.s.diary!=="night")map.set(day,{day,row,s});
  }
  return [...map.values()].sort((a,b)=>b.day.localeCompare(a.day));
}
export function sleepEvidence(nights:ReturnType<typeof nightsFrom>,doses:DoseRow[],potentials:EffectRow[]=[]){
  const rows=nights.map(n=>{
    const bed=typeof n.s.bedtime==="string"&&n.s.bedtime?new Date((n.s.bedDate||previousDay(n.day))+"T"+n.s.bedtime).getTime():NaN;
    const events=new Set<string>(),sedatives=new Set<string>();
    let caffeine=false, stimulant=false;
    const inWindow=(at:number)=>Number.isFinite(bed)&&at<=bed&&at>=bed-8*3600000;
    for(const d of doses){
      if(d.archived)continue;
      const t=Date.parse(d.at),m=d.meal_context;
      const time=(v:number)=>new Date(v).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
      if(inWindow(t)){
        const name=d.substance_name.toLowerCase();
        const recorded=potentials.filter(e=>e.substance_id===d.substance_id&&!e.dose_entry_id&&e.information_type==="referencia"&&e.intensity>0&&e.direction==="aumento");
        if(/clonazepam|metadona|clonidina/.test(name)||recorded.some(e=>/seda[çc][ãa]o|sonol[eê]ncia/i.test(e.effect_name))){sedatives.add(name);events.add(d.substance_name+" às "+time(t));}
        if(/cafe[ií]na/.test(name)){caffeine=true;events.add(d.substance_name+" às "+time(t));}
        if(/metilfenidato|lisdexanfetamina|anfetamina|modafinil/.test(name)||recorded.some(e=>/vig[ií]lia|estimula[çc][ãa]o/i.test(e.effect_name))){stimulant=true;events.add(d.substance_name+" às "+time(t));}
      }
      if(m?.caffeine==="Sim"&&m.caffeine_minutes!=null&&m.caffeine_minutes!==""&&Number(m.caffeine_minutes)>=0){
        const at=t-Number(m.caffeine_minutes)*60000;
        if(inWindow(at)){caffeine=true;events.add("Cafeína "+(m.caffeine_mg?m.caffeine_mg+" mg estimados":"sem quantidade informada")+" às "+time(at));}
      }
    }
    return {...n,caffeine,stimulant,events:[...events],sedatives:sedatives.size,bedKnown:Number.isFinite(bed),
      poor:(typeof n.s.hours==="number" && typeof n.s.goalHours==="number" && n.s.hours<n.s.goalHours)||(n.s.restorative==="Não"||n.s.restorative==="nao")||n.s.restorative==="nao_reparador"||["fragmentado","parcial","total"].includes(String(n.s.status))};
  });
  let streak=0;
  for(const [i,r] of rows.entries()){
    if(!r.poor||(i>0&&previousDay(rows[i-1]!.day)!==r.day))break;
    streak++;
  }
  return {rows,streak};
}
