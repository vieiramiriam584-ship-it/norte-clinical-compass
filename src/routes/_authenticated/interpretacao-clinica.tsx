import { createFileRoute, Link } from "@tanstack/react-router";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { buildPatientNarrative } from "@/lib/engine/patient-context";

export const Route = createFileRoute("/_authenticated/interpretacao-clinica")({
  component: () => <PatientAnalysisGate area="Interpretação clínica"><Interpretation /></PatientAnalysisGate>,
});

function Interpretation() {
  const { ws, patient } = useApp();
  if (!patient) return null;
  const doses = ws.doses.filter(d => !d.archived && Date.parse(d.at) <= Date.now());
  const checkins = ws.checkins.filter(c => Date.parse(c.at) <= Date.now());
  const findings = buildPatientNarrative(patient, doses.map(d => ({...d, name: d.substance_name})), checkins);
  return <div className="space-y-4">
    <PageHeader title="Interpretação clínica" eyebrow={patient.display_label || patient.code}
      description={`${doses.length} exposições e ${checkins.length} check-ins disponíveis até o momento.`} />
    {doses.length === 0 && checkins.length === 0 && <p>Para acompanhar a evolução temporal, registre uma exposição ou um check-in no <Link className="underline" to="/diario">diário</Link>.</p>}
    {findings.map(f => <Section key={f.id} title={f.heading} description={f.area}>
      <p><strong>Base registrada</strong> · {f.evidence}</p>
      <p>{f.interpretation}</p><p>{f.nextSteps}</p>
      <p className="mt-2 text-sm text-muted-foreground">{f.caveat}</p>
      <a className="text-sm underline" href={f.source} target="_blank" rel="noreferrer">Diretriz de referência</a>
    </Section>)}
  </div>;
}