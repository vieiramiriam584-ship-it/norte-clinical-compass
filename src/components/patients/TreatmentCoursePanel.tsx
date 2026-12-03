import {useServerFn} from "@tanstack/react-start";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {fmtDateTime} from "@/lib/format";
import {object} from "@/lib/engine/treatment-checkin";
import {treatmentCourse,treatmentVisits} from "@/lib/engine/treatment-course";
import {observedCheckinStatements,observedCheckinText} from "@/lib/engine/checkin-narrative";
import type {Workspace} from "@/lib/db/workspace";
import {reviewTreatment} from "@/lib/ai/treatment-synthesis.functions";
export function TreatmentCoursePanel({ws,start,end,referenceTime=Date.now()}:{ws:Workspace;start?:string;end?:string;referenceTime?:number}){
 const review=useServerFn(reviewTreatment);
 const [days,setDays]=useState(30),[med,setMed]=useState(""),[kind,setKind]=useState("todos");
 const until=end?Math.min(referenceTime,new Date(end+"T23:59:59.999").getTime()):referenceTime;
 const visits=treatmentVisits(ws.checkins,start?new Date(start+"T00:00:00").getTime():until-days*86400000,until);
 const meds=new Map(visits.flatMap(v=>v.frame.meds.map(m=>[m.id,m.name] as const)));
 const id=meds.has(med)?med:meds.keys().next().value??"";
 const {matched,trends,regimens}=treatmentCourse(visits,id,kind,ws.checkins);
 const last=matched.at(-1),current=last?.frame.meds.find(m=>m.id===id);
 const targetTrends=trends.filter(t=>t.q.targets.includes(id));
 const partial=["basal","livre"].some(mode=>targetTrends.some(t=>t.kind===mode&&t.direction==="melhora numérica")&&targetTrends.some(t=>t.kind===mode&&["piora numérica","sem variação líquida"].includes(t.direction)));
 const context=matched.flatMap(({row})=>[object(row.sleep).confounders,object(row.sleep).context,typeof object(row.sleep).hours==="number"?"Sono registrado: "+object(row.sleep).hours+" h":""].filter((s):s is string=>typeof s==="string"&&!!s.trim()).map(s=>fmtDateTime(row.at)+" · "+s));
 const facts=[
 {id:"tratamento",text:[current?.name,current?.regimen,...(current?.diagnoses??[])].filter(Boolean).join(" · ")},
 ...(current?.pharmacology??[]).map((text,i)=>({id:"farmacologia"+i,text})),
 ...trends.map((t,i)=>({id:"escala"+i,text:t.q.label+" ("+t.q.direction+", tipo "+t.kind+") · "+t.direction+" · "+t.first.value+" em "+t.first.at+" → "+t.last.value+" em "+t.last.at+" · "+t.points.length+" avaliações do mesmo tipo, "+t.distinctDays+" dias · médias semanais por dia observado "+t.summary.weeks.map(w=>w.mean+" ("+w.days+" dias)").join(", ")+" · amplitude intradiária média "+(t.summary.intraday??"indisponível")+" · basal "+(t.basal?t.basal.value+" em "+t.basal.at:"indisponível")+" · "+t.last.exposure})),
 ...regimens.map((r,i)=>({id:"regime"+i,text:r.at+" · esquema registrado "+r.regimen})),
 ...matched.slice(-8).flatMap(({row,frame},i)=>[...observedCheckinStatements(row).map(part=>({id:"relato"+i+"-"+part.field,text:[row.at,row.kind,part.label,part.text].join(" · ")})),
 ...(frame.attributions[id]?[{id:"percepcao"+i,text:[row.at,row.kind,"Percepção relatada sobre o tratamento",frame.attributions[id]].join(" · ")}]:[]),...frame.exposures.map((d,j)=>({id:"dose"+i+"-"+j,text:[d.at,d.name,d.dose,d.pk,d.pd,d.meal].filter(Boolean).join(" · ")})),
 ...frame.interactions.map((s,j)=>({id:"interacao"+i+"-"+j,text:s}))]),
 ...context.slice(-6).map((s,i)=>({id:"contexto"+i,text:s})),
 {id:"limites",text:"Basais e livres são séries distintas, sem médias conjuntas. Livre versus basal usa o último basal anterior até 24 h, apenas como comparação temporal descritiva. "+(last?.frame.limitations??[]).join(" ")}
 ].filter(f=>f.text).slice(0,80).map(f=>({...f,text:f.text.slice(0,850)}));
 const signature=JSON.stringify([id,kind,facts]);
 const [draft,setDraft]=useState<{key:string;items:{section:string;text:string;ids:string[]}[];ok:boolean}|null>(null),[busy,setBusy]=useState(false);
 return <section className="my-4 space-y-3 rounded-xl border bg-card p-4"><h3 className="text-lg font-semibold">Resposta e tolerabilidade por tratamento</h3>
 {!start&&<select aria-label="Período da análise terapêutica" value={days} onChange={e=>setDays(+e.target.value)}>{[7,14,30,90,365].map(d=><option key={d} value={d}>{d} dias</option>)}</select>}
 {!meds.size?<p className="text-sm">Ainda não há check-ins unificados com tratamentos neste período. Os registros anteriores continuam disponíveis na evolução geral.</p>:<>
 <div className="flex flex-wrap gap-2"><select aria-label="Tratamento em análise" value={id} onChange={e=>setMed(e.target.value)}>{[...meds].map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>
 <select aria-label="Tipo de avaliação" value={kind} onChange={e=>setKind(e.target.value)}><option value="todos">Todos os horários</option><option value="basal">Ao despertar</option><option value="livre">Durante o dia</option></select></div>
 <p className="text-sm">{matched.length} check-ins · {current?.diagnoses.join(", ")} · {current?.regimen}</p>
 <p className="text-xs text-muted-foreground">Basais e livres permanecem em séries separadas, inclusive ao exibir todos os horários. Os registros livres podem se concentrar em momentos de mudança ou desconforto.</p>
 {trends.map(t=><details key={t.q.key+t.q.direction+t.kind} className="rounded border p-2 text-sm"><summary><strong>{t.q.label}</strong> · {t.kind==="basal"?"Ao despertar":t.kind==="livre"?"Registro livre":t.kind} · {t.first.value} → {t.last.value}/100 · {t.direction}{t.oscillates?" · oscilação entre registros":""}</summary>
 <p>{t.q.targets.includes(id)?"Alvo definido":t.q.adverse.includes(id)?"Tolerabilidade monitorada":"Observação funcional ou farmacológica"} · {t.points.length} avaliações em {t.distinctDays} dias. Primeira e última observações do mesmo tipo e com a mesma direção da escala.</p>
 {t.q.clinical?.baseline?.trim()&&t.q.clinical.date&&t.q.clinical.date<=t.last.at.slice(0,10)&&<p>Linha de base cadastrada · {t.q.clinical.date} · {t.q.clinical.baseline}/100 · variação até a última avaliação: {Math.round((t.last.value-Number(t.q.clinical.baseline))*10)/10} pontos.</p>}
 {t.basal&&<p>{t.kind==="basal"?"Primeiro basal comparável":"Último basal anterior (até 24 h)"} · {fmtDateTime(t.basal.at)} · {t.basal.value}/100. Variação até a última avaliação: {t.baselineDelta} pontos.{t.kind==="livre"&&" A proximidade não confirma o mesmo período de vigília."}</p>}
 <p>Médias do primeiro e último dia avaliados · {t.summary.firstDay} → {t.summary.lastDay}. {t.summary.intraday!==null&&"Amplitude intradiária média "+t.summary.intraday+" pontos em "+t.summary.daysCompared+" dia(s). "}</p>
 {t.summary.weeks.length>1&&<p>Trajetória por semana · {t.summary.weeks.map(w=>"S"+w.week+" "+w.mean+"/100 ("+w.days+" dias)").join(" → ")}</p>}
 {t.summary.windows.map(w=><p key={w.phase}>{w.phase} · média {w.mean}/100 em {w.n} registro(s)</p>)}
 {t.points.map(p=><p key={p.id}>{fmtDateTime(p.at)} · {p.kind} · {p.value}/100 · {p.exposure}</p>)}</details>)}
 {partial&&<p>Resposta parcial descritiva entre alvos avaliados no mesmo tipo de check-in. O benefício atribuível ao tratamento permanece incerto.</p>}
 <p className="text-xs text-muted-foreground">Cobertura observacional · {new Set(matched.map(v=>new Date(v.row.at).toLocaleDateString())).size} dias avaliados. A comparação usa dias registrados e preserva lacunas. Uma mudança de duração pode refletir dose, adesão, sono ou evolução do quadro.</p>
 <details><summary>Exposições, mudanças de esquema e interações</summary>{regimens.map(r=><p key={r.at}>{fmtDateTime(r.at)} · esquema observado · {r.regimen}</p>)}
 {matched.slice().reverse().map(({row,frame})=><div className="mt-2 text-xs" key={row.id}><strong>{fmtDateTime(row.at)}</strong>{observedCheckinText(row)&&<p className="whitespace-pre-wrap">{observedCheckinText(row)}</p>}{frame.exposures.length===0&&<p>Sem administração registrada no contexto.</p>}{frame.exposures.map(d=><p key={d.id}>{fmtDateTime(d.at)} · {d.name} · {d.dose} · {d.pk} · {d.pd} · {d.meal}</p>)}{frame.interactions.map((s,i)=><p key={i}>{s}</p>)}{frame.attributions[id]&&<p>Percepção do paciente · {frame.attributions[id]}</p>}{frame.readings.map((r,i)=><p key={i}>{r.meaning} · “{r.quote}”</p>)}</div>)}</details>
 {current?.pharmacology?.length?<details><summary>Alvos moleculares e fontes da ficha</summary>{current.pharmacology.map((f,i)=><p key={i}>{f}</p>)}</details>:null}
 <details><summary>Contexto e limites da interpretação</summary>{context.map((s,i)=><p key={i}>{s}</p>)}{last?.frame.limitations.map(s=><p key={s}>{s}</p>)}<p>Diferenças numéricas são observacionais. Horário, sono, estresse, adesão e coexposições podem modificar a leitura. Benefício sustentado e tolerância exigem seguimento e avaliação clínica.</p></details>
 <Button disabled={busy||!matched.length} variant="outline" onClick={async()=>{setBusy(true);try{const r=await review({data:{facts}});setDraft({key:signature,items:r.items,ok:r.available});}catch{setDraft({key:signature,items:[],ok:false});}finally{setBusy(false);}}}>{busy?"Analisando registros…":"Interpretar evolução com IA"}</Button>
 {draft?.key===signature&&(draft.ok&&draft.items.length?draft.items.map((i,j)=><div key={j}><strong>{i.section}</strong><p>{i.text}</p><details className="text-xs"><summary>Registros de suporte</summary>{i.ids.map(k=><p key={k}>{facts.find(f=>f.id===k)?.text}</p>)}</details></div>):<p>IA indisponível. Os dados observados e a comparação das escalas estão acima.</p>)}
 </>}</section>;
}
