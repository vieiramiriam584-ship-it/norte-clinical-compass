import { describe, it, expect } from "vitest";
import { assertTextPersisted, findTextMismatches } from "@/lib/db/text-integrity";

const big = "Narrativa clínica extensa. ".repeat(4000); // > 100 mil caracteres

describe("persistência integral de narrativas", () => {
  it("aceita roundtrip idêntico de texto com mais de 100 mil caracteres", () => {
    expect(big.length).toBeGreaterThanOrEqual(100_000);
    const saved = JSON.parse(JSON.stringify({ notes: big }));
    expect(() => assertTextPersisted("substances", { notes: big }, saved)).not.toThrow();
  });
  it("acusa falha quando o banco devolve texto truncado", () => {
    expect(findTextMismatches({ notes: big }, { notes: big.slice(0, 65535) })).toEqual(["notes"]);
    expect(() => assertTextPersisted("substances", { notes: big }, { notes: big.slice(0, 1000) })).toThrow(/integralmente/);
  });
});
