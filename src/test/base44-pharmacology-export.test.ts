import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const filename = resolve(process.cwd(), "catalogos", "base44-farmacologia-2026-11-19.json");
const pack = JSON.parse(readFileSync(filename, "utf8")) as {
  format: string;
  entities: Record<string, Array<Record<string, unknown>>>;
};
const items = (name: string) => pack.entities[name] || [];

describe("snapshot farmacológico legado Base44", () => {
  it("contém as cinco monografias solicitadas, com IDs únicos", () => {
    expect(pack.format).toBe("norte_base44_pharmacology_export_v1");
    const s = items("Substance");
    expect(s.map((x) => x["name"]).sort()).toEqual(
      ["Clonazepam", "Clonidina", "Metadona", "Metilfenidato", "Venlafaxina XR"].sort(),
    );
    expect(new Set(s.map((x) => x["id"])).size).toBe(5);
  });

  it("preserva vínculos de efeitos, PK e referências sem registros de paciente", () => {
    const ids = new Set(items("Substance").map((x) => x["id"]));
    for (const record of [...items("SubstanceEffect"), ...items("SubstancePKProfile")])
      expect(ids.has(record["substance_id"])).toBe(true);
    for (const record of items("Reference"))
      expect(ids.has(record["linked_entity_id"])).toBe(true);
    expect(items("SubstanceEffect")).toHaveLength(39);
    expect(items("SubstancePKProfile")).toHaveLength(5);
    expect(items("Reference")).toHaveLength(5);
    expect(items("Interaction")).toHaveLength(4);
    expect(Object.keys(pack.entities).sort()).toEqual(
      ["Interaction", "Reference", "Substance", "SubstanceEffect", "SubstancePKProfile"].sort(),
    );
    expect(JSON.stringify(pack.entities)).not.toMatch(/"patient_id"|"created_by_id"/);
  });

  it("não converte ausência de dose PK ou intensidade em valores presumidos", () => {
    expect(items("SubstanceEffect").some((e) => e["intensity"] === null)).toBe(true);
    expect(items("SubstancePKProfile").some((p) => p["tmax_min_h"] === null)).toBe(true);
  });
});
