import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/kit";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { evaluateToleranceAlerts, type TriageExposure } from "@/lib/engine/tolerance-triage";

export function ToleranceAlertsPanel({ patientId, exposures, reference }: {
  patientId: string; exposures: TriageExposure[]; reference?: number;
}) {
  const query=useMedicationInventory(patientId);
  const medications=query.data?.medications ?? [];
  const alerts=useMemo(
    ()=>evaluateToleranceAlerts(exposures,medications,reference),
    [exposures,medications,reference],
  );
  return <Section title="Tolerância e segurança contextual" description="Interpretação individual dos registros, com tolerância, dose e coexposições. Não calcula risco absoluto nem uma dose segura.">
    {query.isLoading&&<p className="text-sm text-muted-foreground">Carregando tratamentos do prontuário…</p>}
    {query.error&&<p role="alert" className="text-sm text-destructive">Não foi possível carregar as avaliações individuais de tolerância: {String(query.error)}</p>}
    {!query.isLoading&&!query.error&&!alerts.length&&<p className="text-sm text-muted-foreground">Sem alertas específicos gerados para a seleção. Isso não confirma ausência de risco.</p>}
    <div className="space-y-2">{alerts.map(alert=><article key={alert.key}
      className={`rounded-md border p-3 ${alert.level==="prioritário"?"border-destructive/50":""}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Badge variant={alert.level==="prioritário"?"destructive":"outline"}>{alert.level}</Badge>
        <strong className="text-sm">{alert.title}</strong>
        <span className="text-xs text-muted-foreground">{alert.substance}</span>
      </div>
      <p className="text-sm">{alert.explanation}</p>
    </article>)}</div>
    <p className="mt-3 text-xs text-muted-foreground">Gradação qualitativa de tolerância não equivale a confirmação fisiológica, tolerância cruzada nem segurança respiratória. Revisar interrupções, mudanças de dose, via, formulação, comedicações e parâmetros clínicos.</p>
  </Section>;
}
