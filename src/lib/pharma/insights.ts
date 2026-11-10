// Regras de revisão baseadas SOMENTE nos dados existentes no app. Não diagnosticam.
import type { AppData } from "./types";
import { buildTemporalInteractionFindings } from "./curve-engine";

export type Insight = {
  id: string;
  level: "urgente" | "atencao" | "info";
  title: string;
  detail: string;
  basis: string; // de onde veio
  confidence: string;
};

/** Limite geral amplamente citado em diretrizes para "crise hipertensiva" (≥180/≥120 mmHg). */
export const BP_URGENT = { sys: 180, dia: 120 };

export function vitalFlag(sys: number, dia: number): "urgente" | null {
  return sys >= BP_URGENT.sys || dia >= BP_URGENT.dia ? "urgente" : null;
}

export function validateVital(sys: number, dia: number, hr: number | null): string | null {
  if (!Number.isFinite(sys) || !Number.isFinite(dia)) return "Informe sistólica e diastólica.";
  if (sys < 50 || sys > 300) return "Sistólica deve estar entre 50 e 300 mmHg.";
  if (dia < 20 || dia > 200) return "Diastólica deve estar entre 20 e 200 mmHg.";
  if (dia >= sys) return "A diastólica deve ser menor que a sistólica.";
  if (hr !== null && (hr < 20 || hr > 250)) return "Frequência cardíaca deve estar entre 20 e 250 bpm.";
  return null;
}

export function buildInsights(d: AppData): Insight[] {
  const out: Insight[] = [];
  for (const v of d.vitals) {
    if (vitalFlag(v.sys, v.dia)) {
      out.push({
        id: `bp-${v.id}`,
        level: "urgente",
        title: `Pressão registrada ${v.sys}/${v.dia} mmHg`,
        detail: "Valor no patamar que referências gerais tratam como necessidade de avaliação imediata, especialmente com sintomas (dor no peito, falta de ar, alteração neurológica). Procure atendimento.",
        basis: "Seu registro de sinais vitais + limite geral de referência (≥180/≥120).",
        confidence: "Regra simples; não considera contexto clínico.",
      });
    }
  }
  // Interações avaliadas por pares de eventos históricos e curvas específicas da via/formulação.
  for (const finding of buildTemporalInteractionFindings(d, 30)) {
    const severity = finding.rule.severity;
    const temporal = finding.temporalStatus;
    out.push({
      id: `ix-${finding.key}`,
      level: "atencao",
      title: `Revisar interação: ${finding.substanceA.name} × ${finding.substanceB.name}`,
      detail: `Gravidade basal: ${severity}. Sobreposição temporal: ${temporal}. ${finding.rule.caution || finding.rule.mechanism || "Revisão profissional necessária."}`,
      basis: `Eventos históricos registrados; regra: ${finding.rule.source || "fonte não informada"}.`,
      confidence: `${finding.rule.evidence}; fase A no evento B: ${finding.phaseAAtB}; fase B no evento A: ${finding.phaseBAtA}. ${finding.limitations.join(" ")}`,
    });
  }
  for (const s of d.substances.filter((s) => !s.archived)) {
    const highs = Object.entries(s.safety).filter(([, v]) => v.level === "alto");
    if (highs.length && d.logs.some((l) => l.substanceId === s.id)) {
      out.push({
        id: `risk-${s.id}`,
        level: "atencao",
        title: `${s.name}: riscos marcados como altos`,
        detail: highs.map(([k]) => k).join(", "),
        basis: "Aba Segurança da ficha + registros no diário.",
        confidence: s.sourceStatus === "verificado" ? "Ficha verificada." : "Ficha não verificada.",
      });
    }
  }
  const orphan = d.logs.filter((l) => !l.substanceId);
  if (orphan.length)
    out.push({ id: "orphan", level: "info", title: `${orphan.length} registro(s) sem substância na base`, detail: "Vincule-os a uma ficha para que alertas de segurança e interações possam ser avaliados.", basis: "Diário.", confidence: "Inconsistência de dados." });
  const noAmount = d.logs.filter((l) => !l.amount);
  if (noAmount.length)
    out.push({ id: "noamount", level: "info", title: `${noAmount.length} registro(s) sem quantidade`, detail: "Registros incompletos dificultam a revisão com o profissional.", basis: "Diário.", confidence: "Inconsistência de dados." });
  const unverified = d.substances.filter((s) => !s.archived && s.sourceStatus !== "verificado");
  if (unverified.length)
    out.push({ id: "unv", level: "info", title: `${unverified.length} ficha(s) sem fonte verificada`, detail: unverified.map((s) => s.name).join(", "), basis: "Base de substâncias.", confidence: "Sem evidência verificada — alertas derivados dessas fichas são limitados." });
  return out;
}

export function questionsForProfessional(d: AppData): string[] {
  const q: string[] = [];
  const used = new Set(d.logs.map((l) => l.substanceName));
  if (used.size > 1) q.push(`Há interações relevantes entre: ${[...used].join(", ")}?`);
  if (d.vitals.length) q.push("Minhas medidas de pressão e frequência cardíaca estão adequadas para o meu caso? Com que frequência devo medir?");
  if (d.logs.some((l) => l.effects)) q.push("Os sintomas que anotei podem estar relacionados ao que registrei? Algum deles exige atenção imediata?");
  q.push("Quais sinais de alerta devem me levar a procurar atendimento de urgência?");
  return q;
}
