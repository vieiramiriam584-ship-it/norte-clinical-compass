import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/kit";
import { updatePatient, usePatientMutate } from "@/lib/db/patients";
import { findCidEntries, loadCidCatalogs, type CidEntry, type CidSystem } from "@/lib/catalogs/cid";

type Category = "primario" | "secundario" | "diferencial";
type Diagnosis = { name: string; status: string; source: string; code?: string; system?: string; category?: string; verified_catalog?: boolean };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function diagnosisRows(value: unknown): Diagnosis[] {
  return Array.isArray(value) ? value.filter(isRecord).filter((v) => typeof v.name === "string").map((v) => ({
    name: String(v.name), status: typeof v.status === "string" ? v.status : "nao_especificado",
    source: typeof v.source === "string" ? v.source : "",
    code: typeof v.code === "string" ? v.code : undefined,
    system: typeof v.system === "string" ? v.system : undefined,
    category: typeof v.category === "string" ? v.category : undefined,
    verified_catalog: v.verified_catalog === true,
  })) : [];
}

export function PatientDiagnosesPanel({ patientId, existing }: { patientId: string; existing: unknown }) {
  const mutate = usePatientMutate();
  const [catalog, setCatalog] = useState<CidEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [system, setSystem] = useState<CidSystem>("CID-10");
  const [category, setCategory] = useState<Category>("primario");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [source, setSource] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const diagnosed = useMemo(() => diagnosisRows(existing), [existing]);
  const results = useMemo(() => findCidEntries(catalog, query, system), [catalog, query, system]);
  const matched = catalog.some((e) => e.system === system && e.code.toUpperCase() === code.toUpperCase() && e.name === name);
  const systemAvailable = catalog.some((e) => e.system === system);

  useEffect(() => {
    let active = true;
    loadCidCatalogs().then((items) => { if (active) setCatalog(items); }).catch((e) => {
      if (active) toast.error("Não foi possível ler os catálogos CID: " + (e as Error).message);
    }).finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  const choose = (e: CidEntry) => {
    setCode(e.code); setName(e.name); setQuery(e.code + " — " + e.name);
  };
  const persist = async () => {
    if (!name.trim() || !source.trim() || !acknowledged) {
      toast.error("Informe o diagnóstico, a fonte clínica e confirme a classificação."); return;
    }
    const existingArray = Array.isArray(existing) ? existing : [];
    const duplicate = diagnosed.some((d) =>
      (code.trim() && d.code?.toLowerCase() === code.trim().toLowerCase() && d.system === system) ||
      (d.name.toLowerCase() === name.trim().toLowerCase() && d.category === category));
    if (duplicate) { toast.error("Este diagnóstico já está registrado."); return; }
    const newEntry: Diagnosis = {
      name: name.trim(), code: code.trim() || undefined, system: code.trim() ? system : undefined,
      status: category === "diferencial" ? "hipotese" : "confirmado",
      category, source: source.trim(), verified_catalog: Boolean(code.trim() && matched),
    };
    setSaving(true);
    try {
      await mutate(() => updatePatient(patientId, { confirmed_diagnoses: [...existingArray, newEntry] as never }));
      setName(""); setCode(""); setQuery(""); setSource(""); setAcknowledged(false);
      toast.success(category === "diferencial" ? "Hipótese diferencial registrada." : "Diagnóstico registrado com origem.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <Section title="Diagnósticos e hipóteses — CID-10 / CID-11"
      description="Registro longitudinal de diagnósticos primários/secundários e diferenciais. Códigos sem correspondência em catálogo não são marcados como verificados. Dados legados continuam preservados.">
      <div className="mb-4 space-y-2">
        {diagnosed.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum diagnóstico ou hipótese documentado.</p> :
          diagnosed.map((d, i) => (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-sm" key={i}>
              <span className="font-medium">{d.name}</span>
              {d.code && <Badge variant="outline">{d.system || "CID"} {d.code}</Badge>}
              <Badge variant="secondary">{d.category || d.status}</Badge>
              <span className="text-xs text-muted-foreground">{d.source || "Origem não informada no registro antigo"}</span>
              {d.code && !d.verified_catalog && <span className="text-xs text-muted-foreground">Código não conferido neste catálogo</span>}
            </div>
          ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Classificação
          <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3" value={system}
            onChange={(e) => { setSystem(e.target.value as CidSystem); setCode(""); setName(""); setQuery(""); }}>
            <option value="CID-10">CID-10</option><option value="CID-11">CID-11</option>
          </select>
        </label>
        <label className="text-sm">Categoria diagnóstica
          <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3" value={category}
            onChange={(e) => { setCategory(e.target.value as Category); setAcknowledged(false); }}>
            <option value="primario">Primário — confirmado</option>
            <option value="secundario">Secundário — confirmado</option>
            <option value="diferencial">Diferencial — hipótese, não confirmado</option>
          </select>
        </label>
        <div className="md:col-span-2">
          <label className="text-sm">Pesquisar por código ou nome da condição
            <Input className="mt-1" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Digite código ou descrição para filtrar o catálogo"/>
          </label>
          {catalogLoading ? <p className="mt-1 text-xs text-muted-foreground">Lendo catálogos disponíveis…</p>
            : !systemAvailable ? <p className="mt-1 text-xs text-muted-foreground">Catálogo {system} ainda não instalado. Adicione catalogos/{system === "CID-10" ? "cid10" : "cid11"}.json ao repositório para ativar a pesquisa; preenchimento manual segue disponível como não verificado.</p>
            : <p className="mt-1 text-xs text-muted-foreground">{catalog.filter((e) => e.system === system).length} códigos carregados; selecione um resultado para vincular o código de referência.</p>}
          {query.trim() && results.length > 0 && <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border">
            {results.map((e) => <button type="button" key={e.system + e.code} className="block w-full border-b border-border px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => choose(e)}>
              <strong>{e.code}</strong> — {e.name}
            </button>)}
          </div>}
        </div>
        <label className="text-sm">Código (opcional se não documentado)
          <Input className="mt-1" value={code} onChange={(e) => setCode(e.target.value)} placeholder={system + " · código"} />
        </label>
        <label className="text-sm">Nome do diagnóstico / hipótese
          <Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Descrição clínica" />
        </label>
        <label className="text-sm md:col-span-2">Fonte e data da avaliação
          <Input className="mt-1" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Registro de avaliação profissional, documento e data" />
        </label>
      </div>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-1" />
        <span>{category === "diferencial"
          ? "Confirmo que esta é apenas uma hipótese diferencial documentada, não um diagnóstico estabelecido."
          : "Confirmo que o diagnóstico foi estabelecido clinicamente e sua fonte foi conferida."}</span>
      </label>
      {code && !matched && <p className="mt-2 text-xs text-amber-500">O par código/descrição ainda não foi verificado em catálogo disponível. Não será marcado como validado.</p>}
      <Button size="sm" className="mt-3" disabled={saving || !name.trim() || !source.trim() || !acknowledged} onClick={() => void persist()}>
        {saving ? "Salvando…" : category === "diferencial" ? "Registrar hipótese diferencial" : "Adicionar diagnóstico confirmado"}
      </Button>
    </Section>
  );
}
