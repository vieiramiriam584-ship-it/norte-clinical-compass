import { describe, expect, it } from "vitest";
import { parsePiruBackup } from "../lib/pharma/piru-import";

describe("parsePiruBackup", () => {
  it("preserva sessão, dose, unidade, via, timestamp e metadados", () => {
    const time = 1793979230000;
    const result = parsePiruBackup({
      exportSource: "iOS Journal 15.0",
      experiences: [{
        title: "dia de teste",
        creationDate: time,
        location: "local de exemplo",
        text: "nota de sessão",
        isFavorite: true,
        timedNotes: [{ time, text: "nota temporizada" }],
        ratings: [{ label: "Humor", value: "neutro" }],
        ingestions: [{
          time,
          substanceName: "Substância exemplo",
          dose: 12.5,
          units: "mg",
          administrationRoute: "ORAL",
          isDoseAnEstimate: true,
          notes: "nota original",
        }],
      }],
    });

    expect(result.logs).toHaveLength(1);
    expect(result.sessions).toHaveLength(1);
    expect(result.logs[0]!).toMatchObject({
      substanceName: "Substância exemplo",
      amount: "12.5",
      unit: "mg",
      route: "Oral",
      at: new Date(time).toISOString(),
      isDoseEstimate: true,
      notes: "nota original",
      sourceLabel: "iOS Journal 15.0",
    });
    expect(result.logs[0]!.sessionId).toBe(result.sessions[0]!.id);
    expect(result.sessions[0]!).toMatchObject({
      title: "dia de teste",
      location: "local de exemplo",
      text: "nota de sessão",
      isFavorite: true,
      timedNotes: [{ at: new Date(time).toISOString(), text: "nota temporizada" }],
      ratings: [{ label: "Humor", value: "neutro" }],
    });
  });

  it("ignora lançamentos inválidos e rejeita arquivo sem experiências", () => {
    const result = parsePiruBackup({
      experiences: [{ ingestions: [
        { time: 123, substanceName: "" },
        { time: 456, substanceName: "Evento válido", dose: 1, units: "mg" },
      ] }],
    });
    expect(result.logs).toHaveLength(1);
    expect(result.skipped).toBe(1);
    expect(() => parsePiruBackup({})).toThrow(/incompatível/i);
  });
});


describe("Piru 1.8 export v2", () => {
  const base = {
    appVersion: "Piru 1.8 (76)",
    quickLogDoses: [{ substance: "Não deve virar evento", amount: 99, lastUsedAt: 1700000000000 }],
    dailyDoseItems: [{ substance: "Rotina não é evento", amount: 1 }],
    sessions: [{
      id: "session-abc",
      startDate: 1793913600000,
      title: "Sessão v2",
      doses: [{
        id: "dose-123",
        substance: "Cocaine",
        displayNameSnapshot: "Cocaine",
        amount: 12,
        unit: "mg",
        route: "insufflation",
        timestamp: 1793979243000,
        isApproximate: true,
        isUnknownDose: false,
        isBackgroundMed: false,
        tags: ["tag exemplo"],
        timeZone: "America/Sao_Paulo",
      }],
    }],
  };

  it("imports historical doses from sessions and ignores quick-log/routine presets", () => {
    const result = parsePiruBackup(base);
    expect(result.sessions).toHaveLength(1);
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]!).toMatchObject({
      id: "piru-v2:session-abc:dose-123",
      substanceName: "Cocaine",
      amount: "12",
      unit: "mg",
      route: "Insuflada",
      at: new Date(1793979243000).toISOString(),
      isDoseEstimate: true,
      isUnknownDose: false,
      isBackgroundMed: false,
      tags: ["tag exemplo"],
      timeZone: "America/Sao_Paulo",
    });
    expect(result.logs[0]!.sessionId).toBe(result.sessions[0]!.id);
    expect(result.sessions[0]!.id).toBe("piru-v2-session:session-abc");
    expect(result.logs.some((log) => log.substanceName.includes("Não deve"))).toBe(false);
    expect(result.logs.some((log) => log.substanceName.includes("Rotina"))).toBe(false);
  });

  it("creates stable IDs without a dose ID and provides a date title when missing", () => {
    const input = {
      appVersion: "Piru 1.8",
      sessions: [{
        id: "without-title",
        startDate: 1793913600000,
        doses: [{ substance: "Clonidine", amount: 150, unit: "µg", route: "oral", timestamp: 1793913600000 }],
      }],
    };
    const first = parsePiruBackup(input);
    const second = parsePiruBackup(input);
    expect(first.sessions[0]!.title).toBeTruthy();
    expect(first.logs[0]!.id).toBe(second.logs[0]!.id);
    expect(first.logs[0]!.route).toBe("Oral");
    expect(first.logs[0]!.amount).toBe("150");
  });

  it("imports Piru Export v2 sessions and stable dose events without treating presets as exposures", () => {
    const time = 1794055718441;
    const result = parsePiruBackup({
      appVersion: "Piru 1.8 (76)",
      piruExportVersion: 2,
      sessions: [{
        id: "session-123",
        title: "Sessão de teste",
        startDate: time,
        notes: [],
        doses: [{
          id: "dose-123",
          amount: 0.5,
          unit: "mg",
          route: "oral",
          substance: "Clonazepam",
          displayNameSnapshot: "Clonazepam",
          timestamp: time,
          isApproximate: false,
          isUnknownDose: false,
          isBackgroundMed: false,
          tags: [],
        }, {
          id: "dose-456",
          amount: 0.75,
          unit: "mg",
          route: "oral",
          substance: "Clonazepam",
          displayNameSnapshot: "Clonazepam",
          timestamp: time + 60000,
          combinationName: "Clonazepam Solução",
          volumeML: 0.3,
        }, {
          id: "dose-789",
          amount: 15,
          unit: "mg",
          route: "insufflation",
          substance: "Cocaine",
          displayNameSnapshot: "Cocaine",
          timestamp: time + 120000,
        }],
      }],
      customSubstances: [{
        name: "Clonazepam Solução",
        unit: "mL",
        components: [{ substance: "Clonazepam", amountPerUnit: 2.5, unit: "mg" }],
      }],
      dailyDoseItems: [{ substance: "Clonidine" }],
      quickLogDoses: [{ substance: "Cocaine" }, { substance: "Clonazepam" }],
      routineOccurrences: [{ state: "logged" }],
    });

    expect(result.logs).toHaveLength(3);
    expect(result.sessions).toHaveLength(1);
    expect(result.logs[0]!).toMatchObject({
      id: "piru-v2:session-123:dose-123",
      amount: "0.5",
      unit: "mg",
      route: "Oral",
      at: new Date(time).toISOString(),
      externalSourceId: "dose-123",
    });
    expect(result.logs[1]!).toMatchObject({
      formulation: "Clonazepam Solução — Clonazepam: 2.5 mg/mL",
      notes: "Volume registrado no Piru: 0.3 mL",
    });
    expect(result.logs[2]!.route).toBe("Insuflada");
    expect(result.logs.every((log) => log.sessionId === result.sessions[0]!.id)).toBe(true);
    expect(result.sessions[0]!).toMatchObject({
      id: "piru-v2-session:session-123",
      title: "Sessão de teste",
      sourceLabel: "Piru 1.8 (76) · exportação v2",
    });
    expect(result.additionalItems).toEqual(expect.arrayContaining([
      expect.stringContaining("esquema(s) programado(s)"),
      expect.stringContaining("atalho(s) de registro rápido"),
      expect.stringContaining("ocorrência(s) de rotina"),
    ]));
  });

  it("deduplicates v2 events by stable source IDs and rejects unsupported formats", () => {
    const time = 1794055718441;
    const backup = {
      piruExportVersion: 2,
      sessions: [{
        id: "same-session",
        startDate: time,
        doses: [{ id: "same-dose", amount: 1, unit: "mg", route: "oral", substance: "Clonazepam", timestamp: time }],
      }],
    };
    const first = parsePiruBackup(backup);
    const second = parsePiruBackup(backup);
    expect(first.logs[0]!.id).toBe(second.logs[0]!.id);
    expect(first.sessions[0]!.id).toBe(second.sessions[0]!.id);
    expect(() => parsePiruBackup({ piruExportVersion: 1, sessions: [] })).toThrow(/incompatível/i);
  });
});