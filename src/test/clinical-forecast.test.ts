import { describe, expect, it } from "vitest";
import { buildClinicalForecast, routeFamily, substanceFamily } from "@/lib/engine/clinical-forecast";

const base = (id: string, at: string, amount: number) => ({
  id, substance_name: "Metadona", route: "VO", amount, unit: "mg",
  at, archived: false, demo: false, is_unknown_dose: false, is_dose_estimate: false
});
describe("interpretação temporal qualitativa", () => {
  const at = "2026-12-06T16:19:00.000Z"; // 13:19 em Sao Paulo
  const methadone = [
    base("d1", "2026-12-06T11:57:00.000Z", 10),
    base("d2", "2026-12-06T13:54:00.000Z", 10),
    base("d3", "2026-12-06T16:08:00.000Z", 20),
  ];
  it("reconhece tres tomadas reais e nao as funde", () => {
    const result = buildClinicalForecast(methadone, Date.parse(at), 72);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].entries.map(x => x.id)).toEqual(["d1", "d2", "d3"]);
    expect(result.groups[0].totalMg).toBe(40);
    expect(result.groups[0].doseCount).toBe(3);
    expect(result.groups[0].entries[2].hoursSince).toBeCloseTo(11 / 60);
    expect(result.groups[0].entries[0].timing).toContain("Tmax");
    expect(result.groups[0].effects.find(x => x.name.includes("dissociativa"))?.status).toBe("hipotese");
    expect(result.groups[0].effects.find(x => x.name.includes("Sedação"))?.status).toBe("documentado");
  });
  it("exclui tomadas futuras, eventos arquivados e exemplos", () => {
    const result = buildClinicalForecast([
      ...methadone, base("future", "2026-12-06T17:00:00.000Z", 30),
      {...base("archive", "2026-12-06T11:00:00.000Z", 10), archived: true}
    ], Date.parse(at), 24);
    expect(result.excludedFuture).toBe(1);
    expect(result.groups[0].totalMg).toBe(40);
  });
  it("nao soma quantidade desconhecida ou unidades que nao podem ser comparadas", () => {
    const result = buildClinicalForecast([
      ...methadone, {...base("other", "2026-12-06T16:10:00.000Z", 2), unit: "comprimidos"}
    ], Date.parse(at));
    expect(result.groups[0].totalMg).toBeNull();
  });
  it("trata vias diferentes separadamente e nao transfere Tmax oral", () => {
    const result = buildClinicalForecast([
      ...methadone, {...base("nasal", "2026-12-06T16:00:00.000Z", 10), route: "IN"}
    ], Date.parse(at));
    expect(result.groups).toHaveLength(2);
    expect(result.groups.find(x => x.route === "intranasal")?.entries[0].timing).not.toContain("1–7,5");
    expect(routeFamily("intranasal")).toBe("intranasal");
    expect(substanceFamily("Methadone")).toBe("metadona");
  });
  it("nao cria escore de sedacao ou certeza mecanistica sobre dissociacao", () => {
    const result = buildClinicalForecast(methadone, Date.parse(at));
    expect(JSON.stringify(result)).not.toContain('"riskScore"');
    expect(result.groups[0].effects.find(x => x.name.includes("dissociativa"))?.qualification).toContain("Não existe janela");
  });
});


it("separa quantidade recente do histórico e preserva intervalos e unidades",()=>{
 const at=Date.parse("2026-12-06T16:19:00Z");
 const report=buildClinicalForecast([base("old","2026-12-05T11:00:00Z",10),base("one","2026-12-06T11:57:00Z",10),base("two","2026-12-06T13:54:00Z",10)],at,72);
 expect(report.groups[0].totalMg).toBe(30);
 expect(report.groups[0].recentDoseCount).toBe(2);
 expect(report.groups[0].recentTotalMg).toBe(20);
 expect(report.groups[0].entries[2].intervalHours).toBeCloseTo(117/60);
 const c=buildClinicalForecast([{...base("cl","2026-12-06T13:54:00Z",300),substance_name:"Clonidina",unit:"mcg"}],at);
 expect(c.groups[0].totalMg).toBeCloseTo(0.3);
 const n=buildClinicalForecast([{...base("n","2026-12-06T13:54:00Z",10),route:"IN"}],at);
 expect(n.groups[0].source).toBeNull();
});
