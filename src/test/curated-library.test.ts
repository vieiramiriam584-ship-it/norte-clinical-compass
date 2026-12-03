import { describe, expect, it } from "vitest";
import { CURATED_INDEX, buildCuratedIndex, curatedSearch } from "@/lib/library/curated-index";

describe("PharmaCore: índice de referência conservador", () => {
  it("indexa mais de 180 nomes sem duplicar identificadores", () => {
    expect(CURATED_INDEX.length).toBeGreaterThan(180);
    expect(new Set(CURATED_INDEX.map(x=>x.slug)).size).toBe(CURATED_INDEX.length);
    expect(buildCuratedIndex().map(x=>x.slug)).toEqual(CURATED_INDEX.map(x=>x.slug));
  });
  it("permite pesquisa por nome com ou sem acentos", () => {
    const find = (q:string) => CURATED_INDEX.filter(x=>curatedSearch(x,q));
    expect(find("fluoxetina").some(x=>x.name==="Fluoxetina")).toBe(true);
    expect(find("acido valproico").some(x=>x.name==="Ácido valproico")).toBe(true);
  });
  it("não apresenta parâmetros PK/PD imaginados para entradas nominais", () => {
    const nominal = CURATED_INDEX.filter(x=>x.kind==="indice_nominal");
    expect(nominal.length).toBeGreaterThan(170);
    for (const x of nominal) {
      expect(x.seed).toBeNull();
      expect(x.sourceUrls).toEqual([]);
      expect(x.summary).toMatch(/nenhum parâmetro quantitativo foi presumido|precisam ser conferidos/i);
    }
  });
  it("reaproveita os perfis científicos com metadona e sem aprovação automática sem aprová-los", () => {
    const detailed = CURATED_INDEX.filter(x=>x.kind==="perfil_referencia");
    expect(detailed.length).toBe(12);
    const methadone = detailed.find(x => x.name === "Metadona");
    expect(methadone).toBeDefined();
    expect(methadone?.seed?.curveProfiles?.[0]?.tmaxMin).toBe(60);
    expect(methadone?.seed?.curveProfiles?.[0]?.halfLifeMax).toBe(3540);
    expect(methadone?.seed?.curveProfiles?.[0]?.doseScaling).toBe("shape_only");
    for (const x of detailed) {
      expect(x.seed?.sourceLinks.length).toBeGreaterThan(0);
      expect(x.seed?.sourceStatus).not.toBe("verificado");
    }
  });
});
