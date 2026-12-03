import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CURATED_INDEX } from "@/lib/library/curated-index";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
const sql=readFileSync("drizzle/migrations/0004_pharmacore_reference_backfill.sql","utf8");
describe("PharmaCore global bootstrap source data and safe migration",()=>{
 it("contains a unique row per canonical slug and no modification to patient/personal clinical data",()=>{
  expect(CURATED_INDEX).toHaveLength(192);
  expect(new Set(CURATED_INDEX.map(x=>x.slug)).size).toBe(CURATED_INDEX.length);
  expect((sql.match(/INSERT INTO public\.library_substances/g)||[]).length).toBe(CURATED_INDEX.length);
  expect(sql).not.toMatch(/(?:INSERT INTO|UPDATE|DELETE FROM|TRUNCATE)\s+public\.(?:substances|dose_entries|clinical_patients|checkins|library_reviews)\b/i);
 });
 it("preserves the original SQL bootstrap and exposes twelve current sourced monographs without invented PK",()=>{
  const detailed=CURATED_INDEX.filter(x=>x.seed);
  expect(detailed).toHaveLength(12);
  for(const slug of ["metilfenidato","venlafaxina"]){
   const added=detailed.find(x=>x.slug===slug)?.seed;
   expect(added?.qualitativeEffects?.length).toBeGreaterThan(0);
   expect(added?.qualitativeEffects?.every(effect=>effect.intensity===null&&effect.sourceIds.length>0)).toBe(true);
   expect(added?.curveProfiles??[]).toEqual([]);
   expect(added?.sourceStatus).not.toBe("verificado");
  }
  for(const s of buildReferenceSubstances()){
   expect(s.sourceLinks.length).toBeGreaterThan(0);
   expect(s.evidence.length).toBeGreaterThan(0);
  }
  // Historical migration remains unchanged; current references live in versioned code.
  expect(sql.match(/'perfil_referencia'/g)?.length).toBeGreaterThanOrEqual(10);
  expect(sql).toContain("WHERE public.library_substances.completeness='indice_nominal'");
  expect(sql).toContain("nao_verificado");
 });
 it("nominal entries do not acquire undocumented quantitative PK or PD curves",()=>{
  for(const x of CURATED_INDEX.filter(x=>!x.seed)){
   expect(x.sourceUrls).toEqual([]);
   expect(x.kind).toBe("indice_nominal");
  }
 });
});
