import type { TableName } from "@/lib/db/workspace";

/** Tabelas sem coluna legacy_id (filhas identificadas pelo registro pai). */
export const TABLES_WITHOUT_LEGACY_ID: ReadonlySet<TableName> = new Set<TableName>([
  "interaction_participants", "substance_aliases", "pd_effect_profiles", "symptom_records", "orthostatic_measurements", "import_batches", "audit_logs",
  "library_substances", "library_interactions", "library_reviews", "checkins",
  "clinical_patients", "patient_exposure_links", "patient_checkin_links",
  "patient_medications", "medication_inventory_lots", "medication_inventory_movements",
]);
