import { describe, expect, it } from "vitest";
import { buildBundle, ownerGroups, ownerKey, parseCSV } from "@/lib/migration/parse";
import { doseInsert, mapPosition, mergeProfileFillEmpty, substanceChildren, common } from "@/lib/migration/mapping";
import { shouldUpdate } from "@/lib/migration/execute";

const subsCsv = [
  "id,name,generic,drug_class,synonyms,curve_profiles,benefits,created_by,created_by_id,updated_date",
  `s1,Clonidina,clonidine,Agonista alfa-2,"[""Atensina""]","[{""id"":""c1"",""label"":""Oral IR"",""route"":""Oral"",""formulation"":""Comprimido IR"",""tmaxMin"":60,""tmaxMax"":180,""halfLifeMin"":720,""halfLifeMax"":960,""doseScaling"":""shape_only"",""confidence"":""parcial""}]","[{""id"":""b1"",""name"":""Sedação"",""category"":""Neurológicos"",""score"":70}]",ana@ex.com,u1,2026-01-02T10:00:00Z`,
  `s2,Clonazepam,clonazepam,Benzodiazepínico,[],[],[],bruno@ex.com,u2,2026-01-03T10:00:00Z`,
].join("\n");
const dosesCsv = [
  "id,substance_id,substance_name,amount,unit,route,at,is_unknown_dose,created_by",
  "d1,s1,Clonidina,0.1,mg,Oral,2026-01-05T08:00:00Z,false,ana@ex.com",
  "d2,s2,Clonazepam,,mg,Oral,2026-01-05T22:00:00Z,true,bruno@ex.com",
].join("\n");
const vitalsCsv = ["id,sys,dia,hr,at,position,created_by", "v1,118,76,64,2026-01-05T09:00:00Z,Sentado,ana@ex.com"].join("\n");

describe("importação Base44", () => {
  const { bundle } = buildBundle([
    { name: "Substance_export.csv", text: subsCsv },
    { name: "DoseEntry_export.csv", text: dosesCsv },
    { name: "VitalSign_export.csv", text: vitalsCsv },
  ]);

  it("preserva IDs de origem e totais por entidade", () => {
    expect(bundle.sourceSystem).toBe("base44");
    expect(bundle.substances.map((s) => s.meta.legacyId)).toEqual(["s1", "s2"]);
    expect(bundle.doses.map((d) => d.meta.legacyId)).toEqual(["d1", "d2"]);
    expect(bundle.vitals).toHaveLength(1);
  });

  it("separa os proprietários sem misturar registros", () => {
    const groups = ownerGroups(bundle);
    expect(groups.map((g) => g.key).sort()).toEqual(["ana@ex.com", "bruno@ex.com"]);
    expect(groups.find((g) => g.key === "ana@ex.com")!.counts).toEqual({ Substance: 1, DoseEntry: 1, VitalSign: 1 });
    expect(ownerKey(bundle.doses[1]!.meta)).toBe("bruno@ex.com");
  });

  it("mantém relacionamento dose → substância pelo ID de origem", () => {
    expect(bundle.doses[0]!.value.substanceLegacyId).toBe("s1");
  });

  it("converte curva, efeito 0–100 e sinônimos", () => {
    const s = bundle.substances[0]!.value;
    const ch = substanceChildren(s, "new-id", "base44", "batch");
    expect(ch.curves[0]).toMatchObject({ tmax_min: 60, half_life_max: 960, legacy_id: "s1:c1" });
    expect(ch.effects[0]).toMatchObject({ effect_name: "Sedação", intensity: 70, information_type: "referencia" });
    expect(s.synonyms).toEqual(["Atensina"]);
  });

  it("não preenche dose desconhecida", () => {
    const d = bundle.doses[1]!;
    const row = doseInsert(d.value, common(d.meta, "base44", "b"), d.meta.raw, null, null);
    expect(row.amount).toBe("");
    expect(row.is_unknown_dose).toBe(true);
    expect(row.legacy_owner_id).toBe("bruno@ex.com");
  });

  it("mapeia a posição corporal", () => {
    expect(mapPosition("Sentado")).toBe("sentado");
    expect(mapPosition("em pé")).toBe("em_pe");
    expect(mapPosition("")).toBe("nao_informado");
  });
});

describe("idempotência e não sobrescrita", () => {
  const base = { id: "x", legacy_id: "s1", updated_at: "2026-02-01T00:00:00Z", legacy_updated_at: "2026-01-02T10:00:00Z", imported_at: "2026-02-01T00:00:00Z" };
  it("não atualiza quando a origem não é mais recente", () => {
    expect(shouldUpdate(base, { legacyId: "s1", updatedAt: "2026-01-02T10:00:00Z", raw: {} })).toBe(false);
  });
  it("não atualiza registro editado localmente depois da importação", () => {
    expect(shouldUpdate({ ...base, updated_at: "2026-03-01T00:00:00Z" }, { legacyId: "s1", updatedAt: "2026-05-01T00:00:00Z", raw: {} })).toBe(false);
  });
  it("atualiza apenas quando a origem é mais recente e não houve edição local", () => {
    expect(shouldUpdate(base, { legacyId: "s1", updatedAt: "2026-05-01T00:00:00Z", raw: {} })).toBe(true);
  });
  it("perfil: só preenche campos vazios", () => {
    expect(mergeProfileFillEmpty({ renal: "normal", hepatic: "" }, { renal: "reduzida", hepatic: "leve" })).toEqual({ hepatic: "leve" });
  });
});

describe("CSV", () => {
  it("lê aspas, vírgulas e JSON embutido", () => {
    const rows = parseCSV('a,b\n"x, y","[1,2]"\n');
    expect(rows[0]).toEqual({ a: "x, y", b: [1, 2] });
  });
});
