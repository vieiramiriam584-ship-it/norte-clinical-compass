import {useState} from "react";
import {Link} from "@tanstack/react-router";
import type {CurveRow,FormulationRow,SubstanceRow} from "@/lib/db/workspace";
import {auditCurveProfile,auditCatalogProfiles} from "@/lib/pharma/profile-audit";
const label={ausente:"Ausente",parcial:"Parcial",revisar:"Revisar",registrado:"Registrado",opcional:"Opcional não cadastrado"};
export function ProfileAuditPanel({row,form}:{row:CurveRow;form?:FormulationRow}){
 const audit=auditCurveProfile(row,form);
 return <details className="rounded-lg border p-3 text-xs" aria-label="Auditoria científica do perfil">
   <summary className="cursor-pointer text-sm font-semibold">Auditoria do perfil · {audit.conflicts} conflito(s) · {audit.missing} lacuna(s)</summary>
   <p className="mt-2 text-muted-foreground">Auditoria estrutural da ficha, não revisão externa da literatura. Ausência de dados não significa ausência de efeito. A fonte é compartilhada por categoria; não existe evidência individual por campo neste esquema.</p>
   {!!audit.issues.length&&<div className="mt-2 space-y-1" aria-label="Inconsistências e lacunas">{audit.issues.filter(i=>i.level==="conflito").map(i=><p key={i.id} className="rounded border border-destructive/30 p-2"><strong>{i.field} · conflito</strong> — {i.detail}</p>)}</div>}
   <div className="mt-3 space-y-2">{audit.fields.map(f=><div key={f.key} className="rounded border p-2"><div className="flex flex-wrap justify-between gap-1"><strong>{f.label}</strong><span>{label[f.state]}</span></div><p className="tabular-nums">{f.min??"—"}–{f.max??"—"} {f.unit}</p><p className="text-muted-foreground">{f.reason}</p>{f.source&&<p className="break-words">Fonte da categoria: {f.source}{f.confidence?" · confiança cadastrada: "+f.confidence:""}</p>}</div>)}</div>
 </details>;
}
export function CatalogAuditPanel({rows,forms,substances}:{rows:CurveRow[];forms:FormulationRow[];substances:SubstanceRow[]}){
 const [filter,setFilter]=useState<"all"|"conflicts"|"missing">("all");
 const active=new Map(substances.filter(s=>!s.archived).map(s=>[s.id,s]));
 const profiles=auditCatalogProfiles(rows.filter(r=>active.has(r.substance_id)),forms);
 const absent=forms.filter(f=>active.has(f.substance_id)&&!rows.some(r=>r.substance_id===f.substance_id&&r.formulation_id===f.id));
 const matching=profiles.filter(p=>filter==="conflicts"?p.conflicts>0:filter==="missing"?p.missing>0:p.issues.length>0).sort((a,b)=>b.conflicts-a.conflicts||b.missing-a.missing||a.row.label.localeCompare(b.row.label,"pt-BR"));
 return <details className="mb-4 rounded-xl border bg-card p-3" aria-label="Central de revisão farmacológica">
  <summary className="cursor-pointer font-semibold">Central de revisão farmacológica</summary>
  <p className="mt-2 text-xs text-muted-foreground">Fila de revisão das fichas ativas. Não mede risco clínico nem certifica fontes; nenhuma informação é corrigida automaticamente.</p>
  <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
   {[[profiles.length,"Perfis cadastrados"],[profiles.filter(p=>p.conflicts>0).length,"Perfis com conflitos"],[profiles.filter(p=>p.missing>0).length,"Perfis com lacunas"],[absent.length,"Apresentações sem perfil"]].map(([n,l])=><div key={l} className="rounded border p-2"><strong className="block text-lg">{n}</strong>{l}</div>)}
  </div>
  <label className="mt-3 block text-xs">Fila<select className="ml-2 rounded border bg-background p-1" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Todas as pendências</option><option value="conflicts">Conflitos estruturais</option><option value="missing">Lacunas de parâmetros</option></select></label>
  <div className="mt-3 space-y-2 max-h-[36rem] overflow-auto">
   {matching.map(p=><article key={p.row.id} className="rounded border p-2 text-xs"><p className="font-semibold">{active.get(p.row.substance_id)?.name} · {p.row.label||p.row.formulation} · {p.row.route}</p><p>{p.conflicts} conflito(s) · {p.missing} lacuna(s) · {p.issues.length} apontamento(s)</p><details className="my-1"><summary>Ver apontamentos</summary>{p.issues.map(i=><p key={i.id} className="mt-1">{i.field}: {i.detail}</p>)}</details><Link className="text-primary underline" to="/substancias/$id" params={{id:p.row.substance_id}} search={{aba:"pk",form:p.row.formulation_id??undefined}}>Revisar apresentação / PK</Link></article>)}
   {filter!=="conflicts"&&absent.map(f=><article key={f.id} className="rounded border p-2 text-xs"><p>{active.get(f.substance_id)?.name} · {f.label||f.presentation} · {f.route} · sem perfil vinculado</p><Link to="/substancias/$id" params={{id:f.substance_id}} search={{aba:"pk",form:f.id}} className="text-primary underline">Configurar apresentação</Link></article>)}
   {!matching.length&&(filter==="conflicts"||!absent.length)&&<p className="text-xs">Nenhuma pendência nesta seleção. Isso não certifica a validade científica.</p>}
  </div>
 </details>;
}
