import { SubstanceReferences } from "@/components/substances/SubstanceReferences";
import { useEffect, useState } from "react";
import { FormulationSelector, FormulationProfilePanel } from "@/components/substances/FormulationWorkspace";
import { FormulationsTab } from "@/components/substances/FormulationsTab";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Copy, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, LoadingBlock, PageHeader, QualityBadge, Section, SeverityBadge, ConfirmButton } from "@/components/kit";
import { ChildTable, type FieldSpec } from "@/components/forms";
import { AuditTrail } from "@/components/AuditTrail";
import { ProfileTab, PdProfileFields, SafetyTab } from "@/components/substances/ProfileTab";
import { EffectsEditor } from "@/components/substances/EffectsTab";
import { DosesTab } from "@/components/substances/DosesTab";
import { CurvesTab } from "@/components/substances/CurvesTab";
import { PharmacologyOverview } from "@/components/substances/PharmacologyOverview";
import { TemporalRangeEditor } from "@/components/substances/TemporalRangeEditor";
import { ClinicalIntegrationSummary } from "@/components/substances/ClinicalIntegrationSummary";
import { AdvancedTab } from "@/components/substances/AdvancedTab";
import { duplicateSubstance, exportSubstances } from "@/components/substances/clone";
import { useApp } from "@/lib/db/use-app";
import { useLibrary, setReviewStatus } from "@/lib/library/service";
import { deleteRow, updateRow, useMutate } from "@/lib/db/workspace";
import {
  AFFINITY_METRICS, CONFIDENCE, normalize, PD_ACTIONS, PK_PARAMETERS, pkParamLabel, REVIEW_STATUS, ROUTES,
  SOURCE_NATURES, sourceNatureLabel, TARGET_TYPES,
} from "@/lib/domain";
import { download } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/substancias/$id")({
  validateSearch:(input:Record<string,unknown>)=>{
    const tabs=["perfil","formulacoes","doses","pk","pd","curvas"] as const;
    const aba=tabs.find(tab=>tab===input.aba);
    const formulacao=typeof input.formulacao==="string"?input.formulacao:undefined;
    return {aba,formulacao} as {aba?:typeof tabs[number];formulacao?:string};
  },
  head: () => ({ meta: [{ title: "Ficha da substância — Norte Clinical Sync" }] }),
  component: SubstancePage,
});

const COMMUNITY = /psychonautwiki|drugs-?community|tripsit|erowid|reddit|bluelight/i;
const sourceSpecs: FieldSpec[] = [
  { key: "title", label: "Título", wide: true }, { key: "authors", label: "Autores" }, { key: "organization", label: "Organização" },
  { key: "url", label: "URL", wide: true }, { key: "doi", label: "DOI" }, { key: "pmid", label: "PMID" }, { key: "year", label: "Ano", type: "number" },
  { key: "journal", label: "Periódico" }, { key: "study_type", label: "Tipo de estudo" },
  { key: "data_nature", label: "Natureza", type: "select", options: SOURCE_NATURES.map((s) => ({ value: s.value, label: s.label })) },
  { key: "population", label: "População" }, { key: "formulation", label: "Formulação" }, { key: "route", label: "Via" },
  { key: "evidence_level", label: "Nível de evidência", type: "select", options: [...CONFIDENCE] },
  { key: "status", label: "Status", type: "select", options: [{ value: "verificado", label: "Verificado" }, { value: "parcial", label: "Parcial" }, { value: "nao_verificado", label: "Não verificado" }] },
  { key: "accessed_at", label: "Data de acesso", type: "date" }, { key: "limitations", label: "Limitações", type: "textarea" }, { key: "notes", label: "Notas", type: "textarea" },
];

function SubstancePage() {
  const { id } = Route.useParams();
  const {aba,formulacao}=Route.useSearch();
  const [formId,setFormId]=useState(formulacao??"");
  const [simple,setSimple]=useState(true);
  const [activeTab,setActiveTab]=useState<string>(aba??"pd");
  useEffect(()=>{setFormId(formulacao??"");setActiveTab(aba??"pd");},[id,aba,formulacao]);
  const simpleTabs=["perfil","formulacoes","doses","pk","pd","curvas"];
  const { ws, isLoading } = useApp();
  const mutate = useMutate();
  const navigate = useNavigate();
  const library = useLibrary();
  const s = ws.substances.find((x) => x.id === id);
  if (isLoading) return <LoadingBlock />;
  if (!s) return <EmptyState title="Ficha não encontrada." action={<Button asChild variant="outline"><Link to="/substancias">Voltar às substâncias</Link></Button>} />;

  const sources = ws.sources.filter((x) => x.substance_id === id);
  const formulations = ws.formulations.filter((x) => x.substance_id === id);
  const selectedForm=formId?formulations.find(f=>f.id===formId):formulations[0];
  const formSelector=<FormulationSelector forms={formulations} value={selectedForm?.id??""} onChange={setFormId}/>;
  const formPanel=(mode:"pk"|"pd"|"curvas")=>selectedForm?<FormulationProfilePanel key={id+":"+selectedForm.id+":"+mode} form={selectedForm} curves={ws.curves.filter(c=>c.substance_id===id)} mode={mode} ws={ws} simple={simple}/>:<Section title={formulations.length?"Selecione uma apresentação disponível":"Cadastre uma apresentação primeiro"}><Button onClick={()=>{setActiveTab("formulacoes");}}>Abrir formulações</Button></Section>;
  const srcOpts = sources.map((x) => ({ value: x.id, label: x.title.slice(0, 60) }));
  const fOpts = formulations.map((x) => ({ value: x.id, label: x.label || x.presentation }));
  const refEffects = ws.effects.filter((e) => e.substance_id === id && !e.dose_entry_id);
  const ruleIds = new Set([...ws.rules.filter((r) => r.owner_substance_id === id).map((r) => r.id), ...ws.participants.filter((p) => p.substance_id === id).map((p) => p.rule_id)]);
  const rules = ws.rules.filter((r) => ruleIds.has(r.id));
  const nameOf = (sid: string | null) => ws.substances.find((x) => x.id === sid)?.name;

  const pkSpecs: FieldSpec[] = [
    { key: "parameter", label: "Parâmetro", type: "select", options: PK_PARAMETERS.map((p) => ({ value: p.key, label: p.label })), allowCustom: true },
    { key: "category", label: "Grupo", type: "select", options: [...new Set(PK_PARAMETERS.map((p) => p.category))], allowCustom: true },
    { key: "value_numeric", label: "Valor numérico", type: "number" }, { key: "value_text", label: "Valor descritivo", type: "textarea" },
    { key: "unit", label: "Unidade" }, { key: "range_min", label: "Mínimo", type: "number" }, { key: "range_max", label: "Máximo", type: "number" },
    { key: "formulation_id", label: "Formulação", type: "select", options: fOpts }, { key: "formulation_label", label: "Formulação (texto)" },
    { key: "route", label: "Via", type: "select", options: ROUTES, allowCustom: true }, { key: "population", label: "População estudada" },
    { key: "confidence", label: "Confiança", type: "select", options: [...CONFIDENCE] },
    { key: "data_nature", label: "Natureza dos dados", type: "select", options: SOURCE_NATURES.map((x) => ({ value: x.value, label: x.label })) },
    { key: "evidence_source_id", label: "Fonte cadastrada", type: "select", options: srcOpts }, { key: "source_text", label: "Referência (texto)" },
    { key: "limitations", label: "Limitações", type: "textarea" }, { key: "notes", label: "Notas", type: "textarea" },
  ];
  const tSpecs: FieldSpec[] = [
    { key: "target", label: "Alvo" }, { key: "target_type", label: "Tipo", type: "select", options: TARGET_TYPES }, { key: "system", label: "Sistema" },
    { key: "action", label: "Ação", type: "select", options: PD_ACTIONS, allowCustom: true },
    { key: "role", label: "Papel", type: "select", options: [{ value: "primario", label: "Primário" }, { value: "secundario", label: "Secundário" }, { value: "nao_definido", label: "Não definido" }] },
    { key: "affinity_metric", label: "Métrica de afinidade", type: "select", options: AFFINITY_METRICS }, { key: "affinity_value", label: "Valor", type: "number" },
    { key: "affinity_unit", label: "Unidade (ex.: nM)" }, { key: "potency_text", label: "Potência" }, { key: "efficacy_text", label: "Eficácia" },
    { key: "selectivity", label: "Seletividade" }, { key: "species", label: "Espécie / sistema experimental" },
    { key: "experimental_context", label: "Contexto experimental", type: "textarea" }, { key: "functional_notes", label: "Notas funcionais", type: "textarea" },
    { key: "confidence", label: "Confiança", type: "select", options: [...CONFIDENCE] }, { key: "evidence_source_id", label: "Fonte cadastrada", type: "select", options: srcOpts }, { key: "source_text", label: "Referência (texto)" },
  ];
  
  const aliasSpecs: FieldSpec[] = [
    { key: "alias", label: "Alias" },
    { key: "kind", label: "Tipo", type: "select", options: ["sinonimo", "comercial", "generico", "abreviacao", "giria"] },
  ];

  const sourceCount = ws.sources.filter(x=>x.substance_id===id).length + s.source_links.length;
  const approved = s.review_status === "aprovado";
  const canApprove = !approved && s.source_status === "verificado" && sourceCount > 0;
  const linkedLibrary = library.data?.substances.find(x=>x.slug===s.library_slug);
  const legacyPk = Array.isArray(s.pk_events) ? (s.pk_events as Array<Record<string, unknown>>).filter((e) => e["min"] != null || e["max"] != null || e["notes"]) : [];

  return (
    <div>
      <PageHeader eyebrow={s.drug_class || "Ficha farmacológica"} title={s.name}
        description={<span className="flex flex-wrap items-center gap-2"><QualityBadge status={s.quality_status} />{s.archived && <Badge variant="outline">Arquivada</Badge>}{s.generic && <span>{s.generic}</span>}{s.legacy_id && <span className="font-data text-[11px]">origem {s.source_system} · {s.legacy_id}</span>}</span>}
        actions={<>
          <Button variant="outline" size="sm" onClick={() => mutate(() => updateRow("substances", id, { archived: !s.archived, change_reason: s.archived ? "Reativada" : "Arquivada" })).catch((e) => toast.error(e.message))}>{s.archived ? <><ArchiveRestore />Reativar</> : <><Archive />Arquivar</>}</Button>
          <Button variant="outline" size="sm" onClick={async () => { try { const nid = await mutate(() => duplicateSubstance(ws, id)); navigate({ to: "/substancias/$id", params: { id: nid } }); } catch (e) { toast.error((e as Error).message); } }}><Copy />Duplicar</Button>
          <Button variant="outline" size="sm" onClick={() => download(`${normalize(s.name).replace(/\W+/g, "-")}.json`, JSON.stringify(exportSubstances(ws, [id]), null, 2), "application/json")}><Download />Exportar</Button>
          <ConfirmButton title="Excluir esta ficha?" description="Os filhos (efeitos, curvas, parâmetros) serão excluídos. Doses registradas mantêm o nome digitado, mas perdem o vínculo com a ficha. Prefira arquivar."
            onConfirm={async () => { try { await mutate(() => deleteRow("substances", id)); navigate({ to: "/substancias" }); } catch (e) { toast.error((e as Error).message); } }}><Trash2 />Excluir</ConfirmButton>
        </>} />
      <div className="mb-4 flex gap-2" role="group" aria-label="Modo de edição">
        <Button size="sm" variant={simple?"default":"outline"} aria-pressed={simple} onClick={()=>{setSimple(true);if(!simpleTabs.includes(activeTab))setActiveTab("pd");}}>Modo simples</Button>
        <Button size="sm" variant={simple?"outline":"default"} aria-pressed={!simple} onClick={()=>setSimple(false)}>Modo completo</Button>
      </div>
      {!simple&&<Section className="mb-4" title="Revisão científica pessoal" description="Os estados da ficha, da fonte e da biblioteca são separados. Marcar uma fonte como verificada não valida automaticamente todos os parâmetros PK/PD.">
        <div className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">Fonte: {s.source_status.replace(/_/g," ")}</Badge><Badge variant="outline">Ficha: {s.review_status.replace(/_/g," ")}</Badge><span className="text-xs text-muted-foreground">{sourceCount} referências vinculadas/links informados</span></div>
        <p className="my-2 text-xs text-muted-foreground">Confira mecanismo, via/formulação, PK, PD, interações e links em suas respectivas abas. Corrija os dados, salve, ajuste o status de fontes no Perfil e então conclua sua revisão.</p>
        {approved?<p className="text-xs text-success">Ficha aprovada manualmente. Alterações futuras precisam de nova revisão se modificarem a evidência.</p>:<ConfirmButton title="Concluir revisão pessoal desta ficha?" confirmLabel="Confirmar revisão" description="Confirmo que conferi os campos, as referências e as limitações. A aprovação não modifica a biblioteca global nem outros prontuários."
          onConfirm={async()=>{if(!canApprove){toast.error("É necessário marcar as fontes como verificadas e registrar ao menos uma referência.");return;}
            try{await mutate(async()=>{await updateRow("substances",id,{review_status:"aprovado",change_reason:"Ficha revisada e aprovada manualmente pelo usuário"});if(linkedLibrary)await setReviewStatus(ws,linkedLibrary,"aprovado","Revisão pessoal concluída após conferência das fontes.");});toast.success("Revisão registrada.");}
            catch(e){toast.error((e as Error).message);}
          }}>Aprovar ficha após revisão</ConfirmButton>}
        {!canApprove&&!approved&&<p className="mt-2 text-xs text-sev-moderate">Antes de aprovar, inclua referências e ajuste o status de fontes para 'verificado' no Perfil.</p>}
      </Section>}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="-mx-1 mb-4 overflow-x-auto px-1"><TabsList className="w-max">
          {[["integrado", "Visão farmacológica"], ["perfil", "Perfil"], ["doses", "Doses"], ["formulacoes", "Formulações"], ["pk", "Farmacocinética"], ["pd", "Farmacodinâmica e potenciais"], ["curvas", "Curvas"], ["seguranca", "Segurança"], ["interacoes", "Interações"], ["fontes", "Fontes"], ["avancado", "Avançado"], ["historico", "Histórico"]].filter(([v])=>!simple||simpleTabs.includes(v!)).map(([v, l]) => <TabsTrigger key={v} value={v!}>{simple&&v==="pd"?"Efeitos PD":l}</TabsTrigger>)}
        </TabsList></div>
        <TabsContent value="integrado"><PharmacologyOverview s={s} ws={ws}/></TabsContent>
        <TabsContent value="perfil" className="space-y-4">
          <ProfileTab s={s} simple={simple} />
          {!simple&&<Section title="Aliases de busca"><ChildTable table="substance_aliases" title="Aliases" rows={ws.aliases.filter((a) => a.substance_id === id) as never} specs={aliasSpecs}
            defaults={{ substance_id: id, kind: "sinonimo" }} validate={(v) => { v["normalized"] = normalize(String(v["alias"] ?? "")); return v["alias"] ? [] : ["Informe o alias."]; }}
            columns={[{ key: "alias", label: "Alias" }, { key: "kind", label: "Tipo" }]} /></Section>}
        </TabsContent>
        <TabsContent value="doses"><DosesTab s={s} formulations={formulations} simple={simple} /></TabsContent>
        <TabsContent value="formulacoes"><FormulationsTab s={s} rows={formulations} onConfigure={fid=>{setFormId(fid);setActiveTab("pk");}}/></TabsContent>
        <TabsContent value="pk" className="space-y-4">
          {formSelector}
          {formPanel("pk")}
          <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Integração e perfis históricos / sem vínculo</summary>
          <ClinicalIntegrationSummary ws={ws} substanceId={id}/>
          {ws.curves.filter(p=>p.substance_id===id&&!p.formulation_id).map(p=><TemporalRangeEditor key={p.id} row={p} substance={s}/>)}</details>
          <details className="rounded-xl border border-border bg-card/70 p-4">
            <summary className="cursor-pointer text-sm font-semibold">Dados ADME especializados <span className="font-normal text-muted-foreground">(opcional; não necessários para preencher as curvas)</span></summary>
            <div className="mt-4"><Section title="Parâmetros farmacocinéticos" description="Nenhum valor é preenchido automaticamente. Valores numéricos sem fonte ficam sinalizados.">
            <ChildTable table="pharmacokinetic_parameters" title="Parâmetros" rows={ws.pkParams.filter((p) => p.substance_id === id) as never} specs={pkSpecs}
              defaults={{ substance_id: id, confidence: "desconhecida", data_nature: "nao_classificado" }}
              validate={(v) => { const p = PK_PARAMETERS.find((x) => x.key === v["parameter"]); if (p && !v["category"]) v["category"] = p.category; if (p && !v["unit"]) v["unit"] = p.unit; return v["parameter"] ? [] : ["Escolha o parâmetro."]; }}
              columns={[{ key: "parameter", label: "Parâmetro", render: (r) => pkParamLabel(String(r["parameter"])) }, { key: "category", label: "Grupo" },
                { key: "value", label: "Valor", render: (r) => <span className="font-data">{r["value_numeric"] != null ? `${r["value_numeric"]} ${r["unit"]}` : String(r["value_text"] || "—").slice(0, 80)}{r["range_min"] != null ? ` (${r["range_min"]}–${r["range_max"]})` : ""}</span> },
                { key: "route", label: "Via" }, { key: "confidence", label: "Confiança" },
                { key: "src", label: "Fonte", render: (r) => r["evidence_source_id"] || r["source_text"] ? "✓" : r["value_numeric"] != null ? <Badge variant="outline" className="border-sev-moderate text-sev-moderate">sem fonte</Badge> : "—" }]} />
          </Section>
</div>
          </details>
          {legacyPk.length > 0 && <Section title="Eventos temporais do registro original" description="Preservados da ficha original (unidades conforme registradas).">
            <table className="w-full text-sm"><tbody>{legacyPk.map((e, i) => <tr key={i} className="border-t border-border"><td className="py-1">{String(e["label"])}</td><td className="font-data">{String(e["min"] ?? "—")}–{String(e["max"] ?? "—")} {String(e["unit"] ?? "")}</td><td className="text-xs text-muted-foreground">{String(e["notes"] ?? "")} {String(e["ref"] ?? "")}</td></tr>)}</tbody></table>
          </Section>}
        </TabsContent>
        <TabsContent value="pd" className="space-y-4">
          {formSelector}
          {formPanel("pd")}
          <details className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Dados moleculares e efeitos gerais da substância</summary>
          <Section title="Alvos farmacodinâmicos" description="Afinidade, potência e eficácia são grandezas distintas; métricas experimentais não são convertidas em intensidade subjetiva.">
            <ChildTable table="pharmacodynamic_targets" title="Alvos" rows={ws.pdTargets.filter((t) => t.substance_id === id) as never} specs={tSpecs} defaults={{ substance_id: id, target_type: "receptor", role: "nao_definido", confidence: "desconhecida" }}
              validate={(v) => (v["target"] ? [] : ["Informe o alvo."])}
              columns={[{ key: "target", label: "Alvo" }, { key: "target_type", label: "Tipo" }, { key: "action", label: "Ação" }, { key: "role", label: "Papel" },
                { key: "aff", label: "Afinidade", render: (r) => <span className="font-data">{r["affinity_value"] != null ? `${r["affinity_metric"]} ${r["affinity_value"]} ${r["affinity_unit"]}` : "—"}</span> },
                { key: "efficacy_text", label: "Eficácia" }, { key: "source_text", label: "Fonte" }]} />
          </Section>
          <PdProfileFields s={s} />
          <EffectsEditor title="Potenciais e efeitos 0–100" description="Direção, intensidade e contexto documentados na mesma aba da farmacodinâmica. A escala não representa segurança, probabilidade ou equivalência de dose." rows={refEffects.filter((e) => e.panel !== "adverso")} target={{ substance_id: id }} />
          <EffectsEditor adverse title="Potenciais adversos 0–100" description="Um mesmo fenômeno pode ser terapêutico ou adverso conforme o contexto e a população." rows={refEffects.filter((e) => e.panel === "adverso")} target={{ substance_id: id }} />
          </details>
        </TabsContent>
        <TabsContent value="curvas" className="space-y-3">{formSelector}{formPanel("curvas")}<details className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Modelos avançados, perfis históricos e parâmetros específicos</summary><CurvesTab substanceId={id} curves={ws.curves.filter((c) => c.substance_id === id)} pdProfiles={ws.pdProfiles.filter((p) => p.substance_id === id)} formulations={formulations} sources={sources} /></details>
          <p className="mt-2 text-sm"><Link to="/curvas" className="text-primary hover:underline">Ver curvas com seus registros →</Link></p></TabsContent>
        <TabsContent value="seguranca"><SafetyTab s={s} /></TabsContent>
        <TabsContent value="interacoes"><Section title="Regras de interação" actions={<Button size="sm" asChild><Link to="/interacoes">Gerenciar / nova regra</Link></Button>}>
          {rules.length === 0 ? <EmptyState title="Nenhuma regra envolve esta substância." description="Ausência de regra não significa ausência de interação." /> : (
            <ul className="divide-y divide-border">{rules.map((r) => {
              const parts = ws.participants.filter((p) => p.rule_id === r.id).map((p) => nameOf(p.substance_id) ?? p.value);
              return <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div><p className="font-medium">{parts.length >= 2 ? parts.join(" + ") : `${s.name} + ${r.with_label}`}</p><p className="text-xs text-muted-foreground">{r.type} · {REVIEW_STATUS.find((x) => x.value === r.review_status)?.label}</p></div>
                <SeverityBadge severity={r.severity} /></li>;
            })}</ul>
          )}
        </Section></TabsContent>
        <TabsContent value="fontes"><Section title="Fontes científicas" description="Priorize ANVISA, FDA, EMA, DailyMed, PubMed. Fontes comunitárias são referência secundária.">
          <SubstanceReferences name={s.name} generic={s.generic}/>
          <ChildTable table="evidence_sources" title="Fontes" rows={sources as never} specs={sourceSpecs} defaults={{ substance_id: id, status: "nao_verificado", data_nature: "nao_classificado", evidence_level: "desconhecida" }}
            validate={(v) => (v["title"] || v["url"] ? [] : ["Informe título ou URL."])}
            columns={[{ key: "title", label: "Título", render: (r) => <span>{String(r["title"])}{COMMUNITY.test(String(r["url"])) && <Badge variant="outline" className="ml-1 text-[10px]">secundária</Badge>}</span> },
              { key: "data_nature", label: "Natureza", render: (r) => sourceNatureLabel(String(r["data_nature"])) }, { key: "year", label: "Ano" }, { key: "status", label: "Status" },
              { key: "url", label: "Link", render: (r) => (r["url"] ? <a className="text-primary hover:underline" href={String(r["url"])} target="_blank" rel="noreferrer">abrir</a> : "—") }]} />
        </Section></TabsContent>
        <TabsContent value="avancado"><AdvancedTab s={s} /></TabsContent>
        <TabsContent value="historico"><Section title="Histórico de alterações"><AuditTrail relatedKey={{ field: "substance_id", value: id }} /></Section></TabsContent>
      </Tabs>
    </div>
  );
}
