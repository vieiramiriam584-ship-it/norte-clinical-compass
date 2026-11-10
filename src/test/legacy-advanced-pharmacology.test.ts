import { describe, expect, it } from "vitest";
import { emptySubstance } from "../lib/pharma/demo";

describe("advanced pharmacology profile", () => {
  it("starts with every advanced section available and empty", () => {
    const substance = emptySubstance();
    expect(substance.targetActions).toEqual([]);
    expect(substance.metabolicFactors).toEqual([]);
    expect(substance.metabolites).toEqual([]);
    expect(substance.pharmacogenomics).toEqual([]);
    expect(substance.neuropsychopharm).toEqual([]);
    expect(substance.formulations).toEqual([]);
    expect(substance.clinicalUses).toEqual([]);
    expect(substance.monitoring).toEqual([]);
    expect(substance.exposureResponse).toEqual([]);
    expect(substance.curveProfiles).toEqual([]);
    expect(substance.populationNotes).toEqual([]);
    expect(substance.sourceStatus).toBe("nao_verificado");
  });
});
