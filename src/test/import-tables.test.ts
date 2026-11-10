import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLES_WITHOUT_LEGACY_ID } from "@/lib/migration/tables";

// O importador pede "legacy_id" de volta ao inserir; pedir uma coluna inexistente faz a importação falhar.
const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
const tables = [...types.split("Views:")[0]!.matchAll(/\n {6}(\w+): \{\n {8}Row: \{([\s\S]*?)\n {8}\}/g)].map((m) => ({ name: m[1]!, hasLegacy: /\n {10}legacy_id:/.test(m[2]!) }));

describe("colunas de origem nas tabelas importadas", () => {
  it("encontra as tabelas do banco", () => expect(tables.length).toBeGreaterThan(15));
  for (const t of tables) {
    it(`${t.name}: lista de tabelas sem legacy_id está correta`, () => {
      expect(TABLES_WITHOUT_LEGACY_ID.has(t.name as never)).toBe(!t.hasLegacy);
    });
  }
});
