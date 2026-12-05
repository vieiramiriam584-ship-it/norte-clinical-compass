import { CLONIDINE_PRESSURE, CLONIDINE_STUDY } from "@/lib/pharma/clonidine-reference";

const fmt = (value: number) => value.toLocaleString("pt-BR");

/** Raw study means in mmHg. No extrapolation, per-dose scaling, or patient readings. */
export function ClonidinePressureStudy() {
  const x = (minute: number) => 38 + 285 * minute / 480;
  const y = (pressure: number) => 100 - (pressure - 55) * 1.25;
  return <figure className="rounded-xl border bg-card p-4" aria-label="Pressão arterial média no estudo da clonidina">
    <figcaption className="font-semibold">Clonidina oral · pressão arterial medida no estudo</figcaption>
    <p className="mt-1 text-xs text-muted-foreground">Cinco voluntários normotensos receberam 300 µg em dose única. Cada ponto é a média do grupo naquele horário.</p>
    <div className="mt-3 grid items-center gap-3 sm:grid-cols-2">
      <svg role="img" aria-label="Pressão sistólica e diastólica médias em mmHg, do basal até oito horas" viewBox="0 0 350 126" className="w-full">
        {[60,80,100,120].map(v=><g key={v}><text x="3" y={y(v)+4} fill="currentColor" fontSize="10">{v}</text><line x1="28" x2="331" y1={y(v)} y2={y(v)} stroke="var(--border)"/></g>)}
        {(["systolic","diastolic"] as const).map((key,i)=><g key={key} stroke={i?"var(--chart-2)":"var(--primary)"} fill={i?"var(--chart-2)":"var(--primary)"}>
          <polyline data-study-series={key} points={CLONIDINE_PRESSURE.map(p=>x(p.minute)+","+y(p[key])).join(" ")} fill="none" strokeWidth="2" strokeDasharray="4 3"/>
          {CLONIDINE_PRESSURE.map(p=><circle key={p.minute} cx={x(p.minute)} cy={y(p[key])} r="3.5"><title>{p.minute/60} h · {fmt(p[key])} mmHg</title></circle>)}
        </g>)}
        {CLONIDINE_PRESSURE.map(p=><text key={p.minute} x={x(p.minute)} y="120" textAnchor="middle" fontSize="10" fill="currentColor">{p.minute/60} h</text>)}
      </svg>
      <table className="w-full text-left text-xs tabular-nums"><caption className="sr-only">Pressão arterial média em mmHg</caption>
        <thead><tr><th>Após a dose</th><th>Sistólica</th><th>Diastólica</th></tr></thead>
        <tbody>{CLONIDINE_PRESSURE.map(p=><tr key={p.minute} className="border-t"><th scope="row" className="py-1.5">{p.minute===0?"Basal":p.minute/60+" h"}</th><td>{fmt(p.systolic)}</td><td>{fmt(p.diastolic)}</td></tr>)}</tbody>
      </table>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">As linhas unem as médias publicadas em mmHg. Para acompanhar a resposta deste paciente, compare suas aferições em “Resposta ao tratamento”. <a href={CLONIDINE_STUDY} target="_blank" rel="noreferrer" className="text-primary underline">Dollery et al. · estudo original</a></p>
  </figure>;
}
