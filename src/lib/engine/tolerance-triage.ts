/** Patient tolerance modifies clinical interpretation, never proves a safe dose. */
export interface TriageExposure {
  id: string; at: string; substanceId: string | null; name: string; amount: string; unit: string; route: string;
}
export interface TriageMedication {
  id: string; substance_id: string | null; medication_name: string; status: string; start_date: string | null;
  regimen?: { tolerance?: string; amount?: string; unit?: string; dailyFrequency?: string; reviews?: {at:string;level:string}[] };
}
export interface ToleranceAlert {
  key: string; level: "atenção" | "prioritário" | "informativo"; substance: string; title: string; explanation: string; evidenceIds: string[];
}
const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const opioid = /metadon|methadon|fentanil|morfina|oxicodon|opioid|heroina|codeina/;
const benzo = /clonazepam|alprazolam|diazepam|lorazepam|midazolam|benzodiazepin/;
const methadone = /metadon|methadon/;
const low = /^(sem tolerancia documentada|baixa|leve)$/;
const high = /^(alta|moderada)$/;
export function evaluateToleranceAlerts(exposures: TriageExposure[], medications: TriageMedication[], reference = Date.now()): ToleranceAlert[] {
  const valid = exposures.filter(x => Number.isFinite(Date.parse(x.at)) && Date.parse(x.at) <= reference);
  const alerts: ToleranceAlert[] = [];
  const medFor = (x:TriageExposure) => medications.find(m => m.status === "ativo" &&
    (m.substance_id && m.substance_id === x.substanceId || normalized(m.medication_name) === normalized(x.name)));
  for(const x of valid) {
    const med = medFor(x);
    const level = normalized(med?.regimen?.tolerance ?? "não avaliada");
    const amount = Number(x.amount.replace(",", "."));
    const opioidExposure = opioid.test(normalized(x.name));
    const methadoneExposure = methadone.test(normalized(x.name));
    const unknown = !med || !med.regimen?.tolerance || /nao avaliada|nao previsivel|complexa/.test(level);
    if (opioidExposure) {
      alerts.push({
        key: "opioid-tolerance-"+x.id, level: unknown ? "atenção" : "informativo", substance:x.name,
        title: unknown ? "Tolerância opioide não estabelecida" : "Tolerância informada: "+med!.regimen!.tolerance,
        explanation: unknown
          ? "Não há evidência clínica suficiente de tolerância recente, contínua e específica. Histórico de uso ou dose prescrita não prova tolerância atual; interrupções podem reduzi-la rapidamente."
          : high.test(level)
            ? "Tolerância moderada/alta autorrelatada ou documentada pode modificar alguns efeitos subjetivos, mas NÃO elimina depressão respiratória, toxicidade por acúmulo, interações ou variabilidade individual. Confirme continuidade, período sem uso e efeitos aos quais se refere."
            : "Tolerância ausente/baixa/leve sugere maior vulnerabilidade a efeitos opioides na exposição; reavaliar dose, continuidade e histórico. Categorias qualitativas não estimam magnitude do risco.",
        evidenceIds: [x.id],
      });
      if(methadoneExposure && Number.isFinite(amount) && amount >= 40 && normalized(x.unit)==="mg" && (low.test(level)||unknown)) {
        alerts.push({
          key:"methadone-high-"+x.id,level:"prioritário",substance:x.name,
          title:"Metadona: dose única elevada com tolerância baixa ou não confirmada",
          explanation:`Administração registrada de ${amount} mg. Em iniciação/reinício ou tolerância reduzida, pode ocorrer depressão respiratória tardia, mesmo sem sedação inicial. O valor de 40 mg é um gatilho conservador de revisão neste software, NÃO um limite seguro nem estimativa de toxicidade. Confirmar prescrição, intervalo sem uso, sinais vitais e coexposições; sintomas de hipoventilação exigem emergência.`,
          evidenceIds:[x.id],
        });
      }
    }
    if (med?.regimen && Number.isFinite(amount) && amount > 0 && med.regimen.amount && med.regimen.unit === x.unit) {
      const prescribed = Number(med.regimen.amount.replace(",", "."));
      if (prescribed > 0 && amount > prescribed) alerts.push({
        key:"prescribed-"+x.id,level:"atenção",substance:x.name,title:"Tomada excede a dose por administração documentada",
        explanation:`Quantidade informada ${amount} ${x.unit}; dose registrada por tomada ${prescribed} ${x.unit}. Confirmar possível mudança de prescrição, erro de entrada ou administração extra. Não inferir segurança a partir da tolerância.`,evidenceIds:[x.id],
      });
    }
  }
  // A pharmacodynamic interaction takes precedence over a reported high tolerance.
  const recent=valid.filter(x=>reference-Date.parse(x.at)<=48*3_600_000);
  const opioids=recent.filter(x=>opioid.test(normalized(x.name))),benzos=recent.filter(x=>benzo.test(normalized(x.name)));
  if(opioids.length&&benzos.length)alerts.push({
    key:"opioid-benzodiazepine",level:"prioritário",substance:"Múltiplas substâncias",
    title:"Coexposição opioide–benzodiazepínico: risco depressor respiratório",
    explanation:"Registros de opioide e benzodiazepínico na janela de triagem de 48 h. Tolerância elevada a um efeito não demonstra tolerância cruzada completa, não neutraliza a ação depressora combinada e não confirma sobreposição de concentrações. Reavaliar via, tempo, sinais clínicos e risco de hipoventilação.",
    evidenceIds:[...opioids,...benzos].map(x=>x.id),
  });
  return alerts;
}
