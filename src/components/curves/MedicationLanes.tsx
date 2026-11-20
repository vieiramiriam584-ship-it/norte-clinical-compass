import { useMemo, useState } from "react";

export interface MedicationLane {
  id: string;
  name: string;
  color: string;
  lines: { key: string; dashed?: boolean }[];
  administrations: number[];
  peaks?: {start:number;end:number;label:string}[];
  describe: (time: number) => string[];
}
interface Props {
  lanes: MedicationLane[];
  rows: Record<string, number | number[]>[];
  start: number;
  end: number;
  now: number;
  cursor: number;
  onSelect: (time: number) => void;
}
const clock = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const stamp = (t: number) => new Date(t).toLocaleString("pt-BR", { day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit" });

export function MedicationLanes({lanes, rows, start, end, now, cursor, onSelect}: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const time = Math.max(start, Math.min(end, hover ?? cursor));
  const x = (t: number) => 100 * (t-start)/(end-start);
  const paths = useMemo(()=>new Map(lanes.flatMap(lane=>lane.lines.map(line=>[line.key,
    rows.filter(r=>Number.isFinite(r[line.key])).map(r=>(100*(Number(r.t)-start)/(end-start)).toFixed(3)+","+(92-84*Number(r[line.key])).toFixed(2)).join(" ")
  ] as const))),[lanes,rows,start,end]);
  const current = now >= start && now <= end;
  return <div className="min-w-0">
    <div className="relative mb-1 h-6 border-b text-xs">
      {current ? <span className="absolute whitespace-nowrap font-semibold" style={{left:x(now)+"%",transform:"translateX(-"+x(now)+"%)"}}>Agora {clock(now)}</span>
      : <span>Agora {stamp(now)} · fora do período exibido</span>}
    </div>
    <div className="space-y-2" onPointerLeave={()=>setHover(null)}>
      {lanes.map(lane=><div key={lane.id}>
        <div className="flex items-center gap-2 text-xs font-semibold"><i className="h-2 w-2 rounded-full" style={{backgroundColor:lane.color}}/>{lane.name}</div>
        <div className="relative h-20 sm:h-24 overflow-hidden rounded border bg-muted/25 touch-pan-y"
          onPointerMove={e=>{const b=e.currentTarget.getBoundingClientRect();setHover(start+(end-start)*Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)));}}
          onClick={e=>{const b=e.currentTarget.getBoundingClientRect();onSelect(start+(end-start)*Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)));}}>
          <svg aria-label={lane.name} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <g stroke="var(--border)" aria-hidden="true">
              {[25,50,75].map(v=><line key={v} x1={v} x2={v} y1={0} y2={100} vectorEffect="non-scaling-stroke"/>)}
              {[8,50,92].map(v=><line key={v} x1={0} x2={100} y1={v} y2={v} strokeDasharray="2 4" vectorEffect="non-scaling-stroke"/>)}
            </g>
            {lane.peaks?.filter(w=>w.end>=start && w.start<=end).map((w,i)=><rect key={"tmax"+i} x={x(w.start)} width={Math.max(0.18,x(w.end)-x(w.start))} y="0" height="100" fill={lane.color} opacity=".11"><title>{w.label}</title></rect>)}
            {lane.lines.map(line=><polygon key={"fill"+line.key} points={"0,92 "+(paths.get(line.key)??"")+" 100,92"} fill={lane.color} opacity=".09"/>)}
            {lane.lines.map(line=><polyline key={line.key} fill="none" stroke={lane.color} strokeWidth={line.dashed?2.3:2.8} vectorEffect="non-scaling-stroke" strokeDasharray={line.dashed?"8 3":undefined}
              points={paths.get(line.key)}/>)}
          </svg>
          {lane.administrations.filter(t=>t>=start&&t<=end).map((t,i)=><span key={i} className="absolute bottom-0 text-[9px]" style={{left:x(t)+"%",color:lane.color}}>▲</span>)}
          {!lane.lines.length&&<span className="absolute left-2 top-2 text-xs text-muted-foreground">Administração registrada · sem curva neste modo</span>}
          <span className="absolute inset-y-0 border-l border-dashed border-primary" style={{left:x(time)+"%"}}/>
          {current&&<span className="absolute inset-y-0 border-l-2 border-foreground" style={{left:x(now)+"%"}}/>}
        </div>
      </div>)}
    </div>
    <div className="relative mt-1 h-5 text-[10px] tabular-nums text-muted-foreground">
      {[0,25,50,75,100].map(pct=>{
        const mark=start+(end-start)*pct/100;
        return <span key={pct} className={"absolute whitespace-nowrap "+(pct===25||pct===75?"hidden sm:block":"")} style={{left:pct+"%",transform:"translateX(-"+pct+"%)"}}>{pct===0||pct===100||end-start>86400000?stamp(mark):clock(mark)}</span>;
      })}
    </div>
    <div className="my-3 rounded-md border p-3"><strong className="text-sm">Leitura em {stamp(time)}</strong>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">{lanes.map(l=><div key={l.id} className="text-xs"><strong>{l.name}</strong>{l.describe(time).map((s,i)=><p key={i}>{s}</p>)}</div>)}</div>
    </div>
  </div>;
}
