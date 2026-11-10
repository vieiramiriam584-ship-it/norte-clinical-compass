import type { AppData, Interaction, KnowledgeRule, Substance } from "./types";
import { normalizeIdentity, participantMatches, substanceAliases } from "./substance-identity";

export type AuditSeverity = "crítico" | "revisar" | "informativo";
export interface InteractionAuditIssue {
  id: string;
  ruleId: string;
  scope: string;
  severity: AuditSeverity;
  title: string;
  detail: string;
  suggestedFix: string;
  rule: Interaction;
}

const highSeverity = new Set(["grave", "contraindicada"]);
const wholePhraseMatch = (phrase: string, target: Substance) => {
  const label = normalizeIdentity(phrase);
  if (!label) return false;
  const aliases = substanceAliases(target);
  if (aliases.some((alias) => label === alias || (" " + label + " ").includes(" " + alias + " "))) return true;
  const classes = [target.drugClass, ...target.subclasses].map(normalizeIdentity).filter((value) => value.length >= 5);
  return classes.some((item) => label === item || (" " + label + " ").includes(" " + item + " "));
};

function auditRule(rule: Interaction, scope: string, data: AppData, participants: Substance[] = []): InteractionAuditIssue[] {
  const issues: InteractionAuditIssue[] = [];
  const evidence = rule.evidence ?? "nao_verificado";
  const source = String(rule.source ?? "").trim();
  const sourceIsUrl = /^https?:\/\/\S+$/i.test(source);
  const add = (suffix: string, severity: AuditSeverity, title: string, detail: string, suggestedFix: string) => {
    issues.push({ id: scope + ":" + rule.id + ":" + suffix, ruleId: rule.id, scope, severity, title, detail, suggestedFix, rule });
  };

  if (!source) {
    add("source-missing", "crítico", "Regra sem fonte", "A regra classifica uma interação sem apresentar uma referência rastreável.", "Adicionar bula, diretriz, revisão ou estudo específico; até lá, manter como não verificada.");
  } else if (!sourceIsUrl) {
    add("source-url", "revisar", "Fonte não é um link verificável", "A referência cadastrada é: " + source, "Substituir ou complementar por URL/DOI/PMID verificável.");
  }

  if (highSeverity.has(rule.severity) && evidence !== "verificado") {
    add("severity-evidence", "crítico", "Gravidade alta sem evidência verificada", "Gravidade cadastrada: " + rule.severity + "; status da evidência: " + evidence + ". A gravidade não deve ser tratada como confirmada.", "Revisar a fonte e a classificação; preservar a incerteza até validação.");
  }

  if (!rule.reviewedAt || !rule.reviewedAt.trim()) {
    add("review-date", "revisar", "Sem data de revisão", "Não há data registrada para saber quando a regra foi conferida pela última vez.", "Registrar a data e o responsável pela revisão.");
  }

  if (!rule.mechanism || !rule.mechanism.trim()) {
    add("mechanism", "revisar", "Mecanismo não descrito", "A regra não explica qual mecanismo farmacocinético, farmacodinâmico ou clínico sustenta o alerta.", "Descrever o mecanismo apenas quando houver suporte da fonte; não inferir por semelhança de classe.");
  }

  if (/contexto de coexposicao|manejo clinico|adjuvante clinico/i.test(rule.type) && rule.severity !== "desconhecida") {
    add("context-not-interaction", "revisar", "Contexto clínico pode estar classificado como interação", "A descrição parece tratar de manejo clínico supervisionado ou contexto de coexposição, não necessariamente demonstrar segurança nem uma interação direta.", "Separar evidência de tratamento supervisionado de evidência sobre coexposição; usar gravidade desconhecida quando o risco da dupla não foi estudado.");
  }

  if (/outros depressores|outras substancias|simpaticomimeticos|inibidores de cyp|indutores enzimaticos/i.test(rule.with)) {
    add("broad-participant", "revisar", "Participante amplo ou classe heterogênea", "O alvo \"" + rule.with + "\" agrupa várias substâncias que podem ter evidências e riscos diferentes.", "Marcar explicitamente como regra de classe, listar inclusões/exclusões e evitar aplicar a todo integrante sem conferência.");
  }

  if (participants.length === 0 && !/outros|classe|inibidores|indutores|opioides|benzodiazepinicos|depressores|simpaticomimeticos/i.test(rule.with)) {
    add("participant-unresolved", "revisar", "Participante não resolvido", "Não foi possível relacionar \"" + rule.with + "\" a uma ficha nem a uma classe cadastrada.", "Conferir o nome, adicionar sinônimo ou criar participante estruturado; não aplicar por aproximação parcial.");
  }

  if (rule.caution && /seguro|sem risco|não interage/i.test(rule.caution) && evidence !== "verificado") {
    add("safety-claim", "crítico", "Afirmação de segurança não sustentada", "A cautela contém uma conclusão de ausência de risco com evidência incompleta.", "Remover a afirmação absoluta e registrar que ausência de evidência não demonstra segurança.");
  }

  return issues;
}

export function auditInteractionCatalog(data: AppData): InteractionAuditIssue[] {
  const issues: InteractionAuditIssue[] = [];
  for (const owner of data.substances) {
    for (const rule of owner.interactions ?? []) {
      const matches = data.substances.filter((candidate) =>
        candidate.id !== owner.id && wholePhraseMatch(rule.with, candidate),
      );
      issues.push(...auditRule(rule, owner.name, data, matches));
    }
  }

  for (const rule of data.interactionRules ?? []) {
    const participants = (rule as KnowledgeRule).participants ?? [];
    const matchesByParticipant = participants.map((participant) =>
      data.substances.filter((substance) => participantMatches(participant, substance, data.knowledgeTerms)),
    );
    const matched = matchesByParticipant.flat();
    if (participants.length < 2) {
      issues.push({
        id: "structured:" + rule.id + ":participants-count",
        ruleId: rule.id,
        scope: "Regras estruturadas",
        severity: "crítico",
        title: "Regra estruturada com menos de dois participantes",
        detail: "Uma regra de interação precisa identificar pelo menos dois participantes distintos.",
        suggestedFix: "Cadastrar todos os participantes explicitamente. Regras com três ou mais participantes são aceitas quando cada participante está identificado.",
        rule,
      });
    }
    participants.forEach((participant, index) => {
      const matches = matchesByParticipant[index] ?? [];
      const label = participant.value || "participante " + (index + 1);
      if (matches.length === 0) {
        issues.push({
          id: "structured:" + rule.id + ":participant-" + index + "-missing",
          ruleId: rule.id,
          scope: "Regras estruturadas",
          severity: "crítico",
          title: "Participante estruturado não reconhecido",
          detail: "O participante " + (index + 1) + ' ("' + label + '") não corresponde a nenhuma substância ou classe cadastrada.',
          suggestedFix: "Corrigir o identificador, sinônimo ou classe deste participante. A regra não deve ser aplicada enquanto a identidade estiver sem correspondência.",
          rule,
        });
      } else if (participant.kind === "substance" && matches.length > 1) {
        issues.push({
          id: "structured:" + rule.id + ":participant-" + index + "-ambiguous",
          ruleId: rule.id,
          scope: "Regras estruturadas",
          severity: "revisar",
          title: "Participante de substância ambíguo",
          detail: 'O participante "' + label + '" corresponde a ' + matches.length + " fichas diferentes.",
          suggestedFix: "Usar o ID inequívoco da ficha ou um sinônimo exclusivo. Não aplicar a regra por correspondência ambígua.",
          rule,
        });
      }
    });
    issues.push(...auditRule(rule, "Regras estruturadas", data, matched));
  }

  const unique = new Map<string, InteractionAuditIssue>();
  for (const issue of issues) unique.set(issue.id, issue);
  const rank: Record<AuditSeverity, number> = { crítico: 0, revisar: 1, informativo: 2 };
  return [...unique.values()].sort((a, b) => rank[a.severity] - rank[b.severity] || a.scope.localeCompare(b.scope));
}
