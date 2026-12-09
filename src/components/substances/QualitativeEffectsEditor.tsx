import { useRef, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, Section } from "@/components/kit";
import { updateRow, useMutate, type SubstanceRow } from "@/lib/db/workspace";
import { curatedMonographFor, CLINICAL_KNOWLEDGE_VERSION } from "@/lib/pharma/curated-pharmacology";
import { objectValue, readQualitativeEffects, type QualitativeEffect } from "@/lib/pharma/qualitative-effects";
import { useVersionedDraft } from "./use-versioned-draft";

const TEXT_FIELDS = [
  ["mechanism", "Mecanismo"], ["evidence", "Natureza e qualidade da evidência"], ["temporal", "Tempo e persistência do efeito"],
  ["doseRelation", "Relação com dose"], ["routeContext", "Via, formulação e população"], ["limitations", "Limitações"], ["source", "Fontes / links"],
] as const;

/** Editable qualitative records use JSON because the historical intensity column cannot store null. */
export function QualitativeEffectsEditor({ s }: { s: SubstanceRow }) {
  const mutate = useMutate();
  const { draft, setDraft, dirty, revision, stale, accept, reload } = useVersionedDraft(s);
  const savingLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const stored = readQualitativeEffects(draft.pd_profile);
  const monograph = curatedMonographFor(s);
  const effects = stored ?? monograph?.effects ?? [];
  const preview = stored === undefined && Boolean(monograph);
  const setEffects = (next: QualitativeEffect[]) => setDraft(old => {
    const profile = objectValue(old.pd_profile);
    // Unknown legacy entries are retained even when this editor cannot display them.
    const opaque = Array.isArray(profile.qualitative_effects) ? profile.qualitative_effects.filter(x => {
      const item = objectValue(x); return typeof item.id !== "string" || typeof item.name !== "string";
    }) : [];
    return { ...old, pd_profile: { ...profile, qualitative_effects: [...opaque, ...next] } as never };
  });
  const edit = (id: string, patch: Partial<QualitativeEffect>) => setEffects(effects.map(effect => effect.id === id ? {
    ...effect, ...patch,
    ...(patch.source !== undefined && patch.source !== effect.source ? { sourceIds: [] } : {}),
    ...(effect.provenance ? { provenance: { ...effect.provenance, status: "editado" as const } } : {}),
  } : effect));
  const save = async () => {
    if (savingLock.current) return;
    if (effects.some(e => !e.name.trim() || e.intensity !== null && (!Number.isFinite(e.intensity) || e.intensity < 0 || e.intensity > 100))) {
      toast.error("Informe o nome de cada efeito e deixe a intensidade vazia ou entre 0 e 100."); return;
    }
    savingLock.current = true; setSaving(true);
    try {
      const profile = objectValue(draft.pd_profile);
      const saved = await mutate(() => updateRow("substances", s.id, {
        pd_profile: (preview ? { ...profile, qualitative_effects: structuredClone(effects) } : profile) as never,
        change_reason: "Edição de efeitos PD qualitativos com fontes; valores desconhecidos preservados",
      }, revision));
      accept(saved); toast.success("Efeitos qualitativos salvos.");
    } catch (e) { toast.error((e as Error).message); }
    finally { savingLock.current = false; setSaving(false); }
  };
  const visible = effects.filter(e => `${e.name} ${e.domain} ${e.role}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  return <Section title="Efeitos PD com fontes" description="Mecanismo, direção, contexto e evidência por efeito. Intensidade desconhecida permanece vazia; estes registros não geram uma curva numérica.">
    <fieldset disabled={saving} className="space-y-3">
      {preview && <p role="status" className="rounded-md border p-3 text-sm">Referência curada {CLINICAL_KNOWLEDGE_VERSION}: {effects.length} efeitos disponíveis para revisar. Salvar cria uma cópia editável nesta ficha. O módulo Conhecimento aplica o pacote às seis fichas de uma vez.</p>}
      {stale && <p role="status" className="text-xs">A ficha mudou durante a edição; seu rascunho foi mantido. <Button type="button" size="sm" variant="outline" onClick={reload}>Descartar rascunho qualitativo e recarregar</Button></p>}
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Filtrar efeitos qualitativos" className="max-w-sm" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome, domínio ou papel do efeito"/>
        <Button type="button" variant="outline" size="sm" onClick={() => {
          setQuery("");
          setEffects([...effects, { id: `personal:${crypto.randomUUID()}`, name: "Novo efeito", domain: "", direction: "", role: "contextual",
            mechanism: "", evidence: "", temporal: "", doseRelation: "", routeContext: "", limitations: "", source: "", sourceIds: [], intensity: null }]);
        }}><Plus/>Adicionar efeito qualitativo</Button>
      </div>
      {!effects.length && <p className="text-sm text-muted-foreground">Nenhum efeito qualitativo cadastrado. Adicione o efeito e indique o que é conhecido e o que permanece sem dados.</p>}
      {visible.map(effect => <details key={effect.id} className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">{effect.name} <span className="font-normal text-muted-foreground">· {effect.domain || "domínio não informado"} · {effect.direction || "direção não informada"} · {effect.intensity === null ? "intensidade não quantificada" : `${effect.intensity}/100 de referência`}</span></summary>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {(["name", "domain", "direction", "role"] as const).map((key, i) => <Field key={key} label={["Nome", "Domínio", "Direção", "Papel clínico"][i]!}>
              <Input aria-label={`${["Nome", "Domínio", "Direção", "Papel clínico"][i]} de ${effect.name}`} value={effect[key]} onChange={e => edit(effect.id, { [key]: e.target.value })}/>
            </Field>)}
            <Field label="Intensidade de referência opcional (0–100)" hint="Vazio = desconhecido. Zero é um dado explícito. Não corresponde automaticamente à resposta no horário.">
              <Input type="number" min={0} max={100} step="any" aria-label={`Intensidade qualitativa de ${effect.name}`} value={effect.intensity ?? ""}
                onChange={e => edit(effect.id, { intensity: e.target.value === "" ? null : Number(e.target.value) })}/>
            </Field>
            <Field label="Escala rápida de referência (0–5)" hint="Cada ponto equivale a 20 na escala de 100.">
              <select value={effect.intensity===null?"":effect.intensity%20===0?String(effect.intensity/20):"preciso"} onChange={e=>edit(effect.id,{intensity:e.target.value===""?null:Number(e.target.value)*20})}>
                <option value="">Sem estimativa</option>{effect.intensity!==null&&effect.intensity%20!==0&&<option value="preciso">{effect.intensity}/100</option>}{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n}/5</option>)}
              </select></Field>
            <Field label="Vias às quais esta evidência se aplica" hint="Separe por ponto e vírgula. Vazio = não especificado; não equivale a validação para todas as vias.">
              <Input aria-label={`Vias da evidência de ${effect.name}`} value={(effect.routes ?? []).join("; ")} onChange={e => edit(effect.id, { routes: e.target.value.split(";").map(v => v.trim()).filter(Boolean) })}/>
            </Field>
          </div>
          <div className="grid gap-3 md:grid-cols-2">{TEXT_FIELDS.map(([key, label]) => <Field key={key} label={label} className={key === "source" ? "md:col-span-2" : ""}>
            <Textarea rows={2} aria-label={`${label} de ${effect.name}`} value={effect[key]} onChange={e => edit(effect.id, { [key]: e.target.value })}/>
          </Field>)}</div>
          {effect.provenance && <p className="text-xs text-muted-foreground">Origem {effect.provenance.catalogId} · versão {effect.provenance.version} · fontes conferidas em {effect.provenance.reviewedAt} · {effect.provenance.status === "editado" ? "cópia editada pelo usuário" : "referência curada"}</p>}
          <Button type="button" size="sm" variant="outline" onClick={() => setEffects(effects.filter(e => e.id !== effect.id))}><Trash2/>Remover {effect.name}</Button>
        </div>
      </details>)}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Button type="button" onClick={save} disabled={saving || !dirty && !preview}><Save/>{saving ? "Salvando…" : "Salvar efeitos qualitativos"}</Button>
        <span className="text-xs text-muted-foreground">{dirty ? "Alterações não salvas" : preview ? "Referência ainda não salva na ficha" : "Sem alterações pendentes"}</span>
      </div>
    </fieldset>
  </Section>;
}
