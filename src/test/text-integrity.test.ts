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


describe("integridade dos horários de sessão e exposição", () => {
  it.each(["journal_entries", "dose_entries"])("aceita o mesmo instante em %s", table => {
    expect(() => assertTextPersisted(table, {at:"2026-11-19T08:28:00.000-03:00"},
      {at:"2026-11-19T11:28:00+00:00"})).not.toThrow();
  });
  it("detecta diferenças de fuso e precisão e preserva texto literal", () => {
    const at = "2026-11-19T11:28:00.123456Z";
    expect(findTextMismatches({at}, {at:"2026-11-19T11:28:00.123457Z"})).toEqual(["at"]);
    expect(findTextMismatches({at}, {at:"2026-11-19T11:28:00.123456-03:00"})).toEqual(["at"]);
    expect(findTextMismatches({notes:at}, {notes:at.replace("Z","+00:00")})).toEqual(["notes"]);
  });
});
