import { describe, expect, it } from "vitest";
import { findCidEntries, parseCidCatalog } from "../lib/catalogs/cid";
import { diagnosisRows } from "../components/patients/PatientDiagnosesPanel";

describe("CID: catalogação de diagnósticos", () => {
  it("lê arrays de códigos CID sem inventar valores", () => {
    const catalog = parseCidCatalog([
      { codigo: "F90.0", descricao: "Distúrbios da atividade e da atenção" },
      { code: "F32.1", name: "Episódio depressivo moderado" },
      { descricao: "sem código" },
    ], "CID-10");
    expect(catalog).toHaveLength(2);
    expect(catalog[0]).toEqual({ system: "CID-10", code: "F90.0", name: "Distúrbios da atividade e da atenção" });
  });
  it("lê árvores e mapas de códigos, evita duplicatas e separa sistemas", () => {
    const a = parseCidCatalog({ chapters: [{ children: [{ code: "6A05", title: "Transtorno do déficit de atenção e hiperatividade" }] }] }, "CID-11");
    const b = parseCidCatalog({ "F90.0": "Distúrbio da atividade e da atenção", "F32.1": "Episódio depressivo moderado" }, "CID-10");
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(2);
    expect(findCidEntries([...a, ...b], "atencao", "CID-11")).toHaveLength(1);
    expect(findCidEntries([...a, ...b], "6A05", "CID-10")).toHaveLength(0);
  });
  it("mantém registros de diagnóstico anteriores sem gerar códigos ausentes", () => {
    expect(diagnosisRows([{ name: "Condição estabelecida", status: "confirmado", source: "Registro" }]))
      .toEqual([{ name: "Condição estabelecida", status: "confirmado", source: "Registro", code: undefined,
        system: undefined, category: undefined, verified_catalog: false }]);
    expect(parseCidCatalog({}, "CID-10")).toEqual([]);
  });
});
