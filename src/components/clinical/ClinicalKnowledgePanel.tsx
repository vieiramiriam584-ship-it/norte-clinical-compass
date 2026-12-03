import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Check, Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section, SeverityBadge } from "@/components/kit";
import { RowDialog } from "@/components/forms";
import { RULE_SPECS } from "@/components/interactions/rule-specs";
import { useApp } from "@/lib/db/use-app";
import { currentUser, deleteRow, fetchWorkspace, insertRow, insertRows, updateRow, useMutate } from "@/lib/db/workspace";
import {
  CLINICAL_KNOWLEDGE_VERSION, CLINICAL_KNOWLEDGE_REVIEWED_AT, CURATED_INTERACTIONS, CURATED_MONOGRAPHS,
  KNOWLEDGE_SOURCES, knowledgeSources,
} from "@/lib/pharma/curated-pharmacology";
import { applyClinicalKnowledgePlan, buildClinicalKnowledgePlan, type KnowledgeApplyReport } from "@/lib/pharma/knowledge-package";

const STATUS = { pending: "Pronto para aplicar", supplement: "Completar campos vazios", installed: "Cópia pessoal preservada",
  preserved: "Conteúdo pessoal preservado", missing: "Sem vínculo inequívoco", ambiguous: "Mais de uma ficha: vínculo ambíguo", incomplete: "Aplicação incompleta: revisar" };
const fieldLabel = (key: string) => RULE_SPECS.find(f => f.key === key)?.label ?? key;

/** A read-only preview until the user explicitly applies the package in their authenticated session. */
export function ClinicalKnowledgePanel() {
  const app = useApp();
  const mutate = useMutate();
  const plan = useMemo(() => buildClinicalKnowledgePlan(app.ws), [app.ws]);
  const lock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<KnowledgeApplyReport | null>(null);
  const [error, setError] = useState("");
  const profiles = plan.substances.filter(s => s.status === "pending").length;
  const newRules = plan.rules.filter(r => r.status === "pending").length;
  const supplements = plan.rules.filter(r => r.status === "supplement").length;
  const pairCount = CURATED_INTERACTIONS.filter(r => r.participants.length === 2).length;
  const trioCount = CURATED_INTERACTIONS.filter(r => r.participants.length === 3).length;
  const apply = async () => {
    if (lock.current) return;
    lock.current = true; setSaving(true); setReport(null); setError("");
    try {
      const result = await mutate(async () => {
        const user = await currentUser();
        return applyClinicalKnowledgePlan(plan, {
          userId: user.id, reload: fetchWorkspace,
          updateSubstance: (id, patch, revision) => updateRow("substances", id, patch, revision),
          insertRule: row => insertRow("interaction_rules", row),
          insertParticipants: rows => insertRows("interaction_participants", rows),
          updateRule: (id, patch, revision) => updateRow("interaction_rules", id, patch, revision),
          deleteCreatedRule: (id, revision) => deleteRow("interaction_rules", id, revision),
        });
      });
      setReport(result);
      if (result.errors.length) toast.error("Aplicação parcial: revise os itens indicados. As gravações concluídas foram preservadas.");
      else toast.success("Pacote aplicado. Efeitos e regras estão disponíveis para edição nas fichas.");
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setSaving(false); }
  };
  return <div className="space-y-4">
    <Section title="Conhecimento farmacológico pesquisado" description={`Versão ${CLINICAL_KNOWLEDGE_VERSION} · fontes conferidas em ${CLINICAL_KNOWLEDGE_REVIEWED_AT}. Prévia de referência com cópias pessoais editáveis.`}>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><strong className="text-2xl">{CURATED_MONOGRAPHS.length}</strong><p className="text-xs">substâncias com monografia qualitativa</p></div>
        <div className="rounded-md border p-3"><strong className="text-2xl">{CURATED_MONOGRAPHS.reduce((n, m) => n + m.effects.length, 0)}</strong><p className="text-xs">efeitos com fontes e contexto</p></div>
        <div className="rounded-md border p-3"><strong className="text-2xl">{pairCount}/15</strong><p className="text-xs">pares cobertos, incluindo lacunas de evidência</p></div>
        <div className="rounded-md border p-3"><strong className="text-2xl">{trioCount}</strong><p className="text-xs">trios com regra própria e tipo de evidência explícito</p></div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">O pacote cobre as seis substâncias abaixo. A biblioteca nominal mais ampla continua com o estado de evidência próprio de cada entrada. Intensidades, probabilidades e fases sem dados ficam vazias. Efeitos qualitativos não criam uma curva nem diagnosticam uma resposta.</p>
      <div className="mt-4 rounded-md border p-3 space-y-2">
        <p className="font-medium text-sm">Esta aplicação: {profiles} fichas PD, {newRules} regras novas e {supplements} complementos de regras existentes.</p>
        <p className="text-xs text-muted-foreground">Revise as fichas e os pares abaixo. O complemento preenche somente os campos indicados como vazios, preserva a gravidade e todos os valores pessoais e anexa as fontes. Cópias já aplicadas, inclusive campos depois apagados, não são repostas automaticamente. Regras arquivadas permanecem arquivadas.</p>
        <Button type="button" className="h-auto min-h-9 max-w-full whitespace-normal text-center" onClick={apply} disabled={saving || app.isLoading || app.ready === false || profiles + newRules + supplements === 0}>
          {saving ? <BookOpen/> : <Download/>}{saving ? "Aplicando pacote…" : "Aplicar pacote revisado às minhas fichas"}
        </Button>
        <p className="text-xs text-muted-foreground">As classificações desta prévia só passam ao motor após salvar as regras na conta. Uma referência curada não substitui a avaliação do caso.</p>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {report && <div role="status" className="mt-3 rounded-md border p-3 text-sm">
        <p className="flex gap-2 items-center"><Check className="size-4"/>{report.profilesApplied} fichas PD preenchidas; {report.rulesApplied} regras criadas; {report.rulesSupplemented} regras complementadas; {report.preserved} registros preservados.</p>
        {report.errors.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{report.errors.map((issue, index) => <li key={index}><strong>{issue.item}:</strong> {issue.message}</li>)}</ul>}
      </div>}
    </Section>
    <Section title="Cobertura dos efeitos PD" description="Cada efeito pode ser editado na aba PD da ficha. Os escores e modelos de curvas já cadastrados permanecem independentes.">
      <div className="grid gap-3 lg:grid-cols-2">{plan.substances.map(item => <article key={item.monograph.id} className="rounded-md border p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{item.monograph.name}</h3><Badge variant="outline">{STATUS[item.status]}</Badge></div>
        <p className="text-xs text-muted-foreground">{item.monograph.mechanism} {item.monograph.routeContext}</p>
        <details><summary className="cursor-pointer text-sm">Revisar {item.monograph.effects.length} efeitos da referência</summary>
          <div className="mt-2 space-y-2">{item.monograph.effects.map(effect => <details key={effect.id} className="rounded border p-2 text-xs">
            <summary className="cursor-pointer font-medium">{effect.name} · {effect.domain} · {effect.direction}</summary>
            <dl className="mt-2 space-y-1">
              <div><dt className="font-semibold">Evidência / papel</dt><dd>{effect.evidence} {effect.role}.</dd></div>
              <div><dt className="font-semibold">Tempo</dt><dd>{effect.temporal}</dd></div>
              <div><dt className="font-semibold">Dose</dt><dd>{effect.doseRelation}</dd></div>
              <div><dt className="font-semibold">Limitações</dt><dd>{effect.limitations} Intensidade não quantificada.</dd></div>
            </dl>
            <div className="mt-2 space-y-1">{knowledgeSources(effect.sourceIds).map(source => <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer" className="block text-primary underline">{source.title}</a>)}</div>
          </details>)}</div>
        </details>
        {item.rows.map(row => <Button key={row.id} size="sm" variant="outline" asChild><Link to="/substancias/$id" params={{ id: row.id }} search={{ aba: "pd" }}><Pencil/>Editar PD de {row.name}</Link></Button>)}
        {item.status === "missing" && <p className="text-xs text-muted-foreground">A referência está disponível; a aplicação aguarda uma ficha pessoal correspondente.</p>}
        {item.status === "ambiguous" && <p className="text-xs text-muted-foreground">Nenhuma ficha será escolhida automaticamente entre correspondências ambíguas.</p>}
      </article>)}</div>
    </Section>
    <Section title="Matriz de pares e regra de três substâncias" description="A cobertura inclui evidência favorável, resultados divergentes e combinações sem interação específica bem estabelecida. Gravidade de consequência e certeza da evidência são dimensões diferentes.">
      <div className="space-y-3">{plan.rules.map(item => <details key={item.definition.id} className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm"><span className="font-semibold">{item.definition.title}</span> <span className="text-muted-foreground">· {STATUS[item.status]}</span></summary>
        <div className="mt-3 space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs">Classificação da referência curada:</span><SeverityBadge severity={item.definition.severity}/><Badge variant="outline">Evidência {item.definition.evidenceQuality}</Badge></div>
          {item.existing.length > 0 && <div className="rounded border p-2 space-y-2">
            <p className="text-xs font-medium">Regras pessoais existentes — gravidade preservada:</p>
            {item.existing.map(row => <div key={row.id} className="flex flex-wrap items-center gap-2"><span>{row.title || row.with_label}</span><SeverityBadge severity={row.severity}/>{row.archived && <Badge variant="outline">Arquivada</Badge>}
              <RowDialog table="interaction_rules" title="Editar regra pessoal" row={row} specs={RULE_SPECS} trigger={<Button size="sm" variant="outline"><Pencil/>Editar regra</Button>}/>
            </div>)}
          </div>}
          {item.supplement && <div className="rounded border p-2 text-xs space-y-1">
            <p><strong>Serão preenchidos:</strong> {item.supplement.fields.map(fieldLabel).join("; ")}.</p>
            <p><strong>Serão preservados:</strong> gravidade, tipo, participantes, status de revisão e {item.supplement.preservedFields.map(fieldLabel).join("; ")}.</p>
            <p>As fontes do complemento serão anexadas às referências existentes. Nenhuma regra duplicada será criada.</p>
          </div>}
          <dl className="grid gap-3 md:grid-cols-2">{([
            ["Evidência", item.definition.evidenceSummary], ["Mecanismo", item.definition.mechanism],
            ["Relação com dose", item.definition.doseRelation], ["Tempo, intervalo e persistência", item.definition.timeRelation],
            ["Via / formulação", item.definition.routeFormulationRelation], ["Benefícios possíveis", item.definition.benefits],
            ["Danos possíveis", item.definition.harms], ["Cardiovascular", item.definition.cardiovascular],
            ["Respiratório", item.definition.respiratory], ["Neurológico", item.definition.neurological], ["Limitações", item.definition.limitations],
          ]).filter(([, value]) => value).map(([label, value]) => <div key={label}><dt className="text-xs font-semibold">{label}</dt><dd className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{value}</dd></div>)}</dl>
          <p className="text-xs">Efeitos opostos podem coexistir. O pacote não fornece intervalo seguro, redosagem ou multiplicador automático por tolerância.</p>
          {knowledgeSources(item.definition.sourceIds).map(source => <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-primary underline">{source.title}</a>)}
        </div>
      </details>)}</div>
    </Section>
    <Section title="Fontes e limites de curadoria">
      <p className="text-sm text-muted-foreground">{KNOWLEDGE_SOURCES.length} fontes primárias ou regulatórias selecionadas. Esta versão cobre um núcleo definido; não equivale a levantamento exaustivo de todos os eventos raros, metabólitos ou populações. Estudos pequenos, resultados negativos, experimentos animais e mecanismos in vitro mantêm suas limitações explícitas.</p>
      <details className="mt-3"><summary className="cursor-pointer text-sm">Abrir registro de fontes</summary><ul className="mt-3 space-y-3">{KNOWLEDGE_SOURCES.map(source => <li key={source.id} className="text-xs">
        <a href={source.url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">{source.title}</a>
        <p>{source.kind} · {source.population}</p><p className="text-muted-foreground">{source.limitations}</p>
      </li>)}</ul></details>
    </Section>
  </div>;
}
