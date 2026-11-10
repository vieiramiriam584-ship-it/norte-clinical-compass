-- Norte Clinical Sync — esquema clínico/farmacológico normalizado, isolado por usuário.

-- ===== Funções utilitárias =====
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Garante que chaves estrangeiras apontem apenas para linhas do mesmo proprietário.
-- Argumentos: pares 'coluna:tabela'.
CREATE OR REPLACE FUNCTION public.enforce_fk_ownership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  pair text; col text; tbl text; ref_id uuid; ref_owner uuid; row_json jsonb;
BEGIN
  row_json := to_jsonb(NEW);
  FOREACH pair IN ARRAY TG_ARGV LOOP
    col := split_part(pair, ':', 1);
    tbl := split_part(pair, ':', 2);
    ref_id := NULLIF(row_json ->> col, '')::uuid;
    IF ref_id IS NOT NULL THEN
      EXECUTE format('SELECT user_id FROM public.%I WHERE id = $1', tbl) INTO ref_owner USING ref_id;
      IF ref_owner IS NULL OR ref_owner <> NEW.user_id THEN
        RAISE EXCEPTION 'Referência inválida em %.%: registro inexistente ou de outro proprietário', TG_TABLE_NAME, col;
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

-- ===== Lotes de importação =====
CREATE TABLE public.import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  source_system text NOT NULL,
  file_names text[] NOT NULL DEFAULT '{}',
  owner_filter text,
  status text NOT NULL DEFAULT 'concluido',
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  report jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Fontes científicas =====
CREATE TABLE public.evidence_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid,
  title text NOT NULL DEFAULT '',
  authors text NOT NULL DEFAULT '',
  organization text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  doi text NOT NULL DEFAULT '',
  pmid text NOT NULL DEFAULT '',
  year integer,
  journal text NOT NULL DEFAULT '',
  study_type text NOT NULL DEFAULT '',
  data_nature text NOT NULL DEFAULT 'nao_classificado',
  population text NOT NULL DEFAULT '',
  sample_size text NOT NULL DEFAULT '',
  formulation text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT '',
  evidence_level text NOT NULL DEFAULT 'desconhecida',
  status text NOT NULL DEFAULT 'nao_verificado',
  limitations text NOT NULL DEFAULT '',
  conflict_of_interest text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  accessed_at date,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Substâncias =====
CREATE TABLE public.substances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  generic text NOT NULL DEFAULT '',
  synonyms text[] NOT NULL DEFAULT '{}',
  brands text[] NOT NULL DEFAULT '{}',
  drug_class text NOT NULL DEFAULT '',
  subclasses text[] NOT NULL DEFAULT '{}',
  categories text[] NOT NULL DEFAULT '{}',
  mechanism text NOT NULL DEFAULT '',
  targets text[] NOT NULL DEFAULT '{}',
  indications text NOT NULL DEFAULT '',
  forms text[] NOT NULL DEFAULT '{}',
  routes text[] NOT NULL DEFAULT '{}',
  presentation text NOT NULL DEFAULT '',
  release text[] NOT NULL DEFAULT '{}',
  profile_notes text NOT NULL DEFAULT '',
  source_links text[] NOT NULL DEFAULT '{}',
  source_status text NOT NULL DEFAULT 'nao_verificado',
  quality_status text NOT NULL DEFAULT 'nao_verificada',
  tags text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  contraindications text NOT NULL DEFAULT '',
  warnings text NOT NULL DEFAULT '',
  emergency_signs text NOT NULL DEFAULT '',
  allergies text NOT NULL DEFAULT '',
  safety_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  pd_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  pk_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  pk_props jsonb NOT NULL DEFAULT '{}'::jsonb,
  safety jsonb NOT NULL DEFAULT '{}'::jsonb,
  advanced jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom jsonb NOT NULL DEFAULT '[]'::jsonb,
  archived boolean NOT NULL DEFAULT false,
  demo boolean NOT NULL DEFAULT false,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.evidence_sources ADD CONSTRAINT evidence_sources_substance_fk FOREIGN KEY (substance_id) REFERENCES public.substances(id) ON DELETE SET NULL;

CREATE TABLE public.substance_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  alias text NOT NULL,
  normalized text NOT NULL,
  kind text NOT NULL DEFAULT 'sinonimo',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (substance_id, normalized)
);

CREATE TABLE public.substance_formulations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  release_type text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT '',
  presentation text NOT NULL DEFAULT '',
  strength text NOT NULL DEFAULT '',
  release_mechanism text NOT NULL DEFAULT '',
  absorption_notes text NOT NULL DEFAULT '',
  food_effect text NOT NULL DEFAULT '',
  manipulation_cautions text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  source_text text NOT NULL DEFAULT '',
  evidence_source_id uuid REFERENCES public.evidence_sources(id) ON DELETE SET NULL,
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pharmacokinetic_parameters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  formulation_id uuid REFERENCES public.substance_formulations(id) ON DELETE SET NULL,
  parameter text NOT NULL,
  category text NOT NULL DEFAULT 'outros',
  value_numeric numeric,
  value_text text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT '',
  range_min numeric,
  range_max numeric,
  route text NOT NULL DEFAULT '',
  formulation_label text NOT NULL DEFAULT '',
  population text NOT NULL DEFAULT '',
  confidence text NOT NULL DEFAULT 'desconhecida',
  data_nature text NOT NULL DEFAULT 'nao_classificado',
  limitations text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  source_text text NOT NULL DEFAULT '',
  evidence_source_id uuid REFERENCES public.evidence_sources(id) ON DELETE SET NULL,
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (range_min IS NULL OR range_max IS NULL OR range_min <= range_max)
);

CREATE TABLE public.pharmacodynamic_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  target text NOT NULL,
  target_type text NOT NULL DEFAULT 'receptor',
  system text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'nao_definido',
  affinity_metric text NOT NULL DEFAULT '',
  affinity_value numeric,
  affinity_unit text NOT NULL DEFAULT '',
  potency_text text NOT NULL DEFAULT '',
  efficacy_text text NOT NULL DEFAULT '',
  selectivity text NOT NULL DEFAULT '',
  functional_notes text NOT NULL DEFAULT '',
  experimental_context text NOT NULL DEFAULT '',
  species text NOT NULL DEFAULT '',
  confidence text NOT NULL DEFAULT 'desconhecida',
  source_text text NOT NULL DEFAULT '',
  evidence_source_id uuid REFERENCES public.evidence_sources(id) ON DELETE SET NULL,
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pk_curve_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  formulation_id uuid REFERENCES public.substance_formulations(id) ON DELETE SET NULL,
  label text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT '',
  formulation text NOT NULL DEFAULT '',
  release text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT 'temporal_proxy',
  absorption_lag_min numeric, absorption_lag_max numeric,
  effect_onset_min numeric, effect_onset_max numeric,
  tmax_min numeric, tmax_max numeric,
  half_life_min numeric, half_life_max numeric,
  effect_duration_min numeric, effect_duration_max numeric,
  subjective_total_min numeric, subjective_total_max numeric,
  come_up_min numeric, come_up_max numeric,
  peak_duration_min numeric, peak_duration_max numeric,
  offset_duration_min numeric, offset_duration_max numeric,
  after_effects_min numeric, after_effects_max numeric,
  ka_per_min numeric,
  dose_scaling text NOT NULL DEFAULT 'shape_only',
  dose_range_min numeric, dose_range_max numeric,
  dose_range_unit text NOT NULL DEFAULT '',
  reference_dose numeric,
  superposition_validated boolean NOT NULL DEFAULT false,
  confidence text NOT NULL DEFAULT 'nao_verificado',
  population text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT '',
  model_source text NOT NULL DEFAULT '',
  limitations text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  effect_timeline_source text NOT NULL DEFAULT '',
  effect_timeline_confidence text NOT NULL DEFAULT 'nao_verificado',
  effect_timeline_limitations text NOT NULL DEFAULT '',
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pd_effect_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid NOT NULL REFERENCES public.substances(id) ON DELETE CASCADE,
  curve_profile_id uuid REFERENCES public.pk_curve_profiles(id) ON DELETE SET NULL,
  effect_name text NOT NULL,
  category text NOT NULL DEFAULT '',
  peak_intensity integer CHECK (peak_intensity IS NULL OR (peak_intensity BETWEEN 0 AND 100)),
  onset_min numeric,
  peak_start_min numeric,
  peak_end_min numeric,
  offset_end_min numeric,
  residual_end_min numeric,
  hysteresis_note text NOT NULL DEFAULT '',
  tolerance_note text NOT NULL DEFAULT '',
  confidence text NOT NULL DEFAULT 'desconhecida',
  source_text text NOT NULL DEFAULT '',
  evidence_source_id uuid REFERENCES public.evidence_sources(id) ON DELETE SET NULL,
  limitations text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Diário (sessões) =====
CREATE TABLE public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now(),
  location text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_favorite boolean NOT NULL DEFAULT false,
  timed_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  ratings jsonb NOT NULL DEFAULT '[]'::jsonb,
  tags text[] NOT NULL DEFAULT '{}',
  data_nature text NOT NULL DEFAULT 'relatado',
  source_label text NOT NULL DEFAULT '',
  external_source_id text,
  archived boolean NOT NULL DEFAULT false,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Doses / exposições =====
CREATE TABLE public.dose_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  formulation_id uuid REFERENCES public.substance_formulations(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.journal_entries(id) ON DELETE SET NULL,
  substance_name text NOT NULL,
  amount text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT '',
  formulation text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT '',
  at timestamptz NOT NULL,
  timezone text NOT NULL DEFAULT '',
  context text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  effects text NOT NULL DEFAULT '',
  symptoms text NOT NULL DEFAULT '',
  tolerance_context text NOT NULL DEFAULT '',
  information_origin text NOT NULL DEFAULT 'relatado',
  is_dose_estimate boolean NOT NULL DEFAULT false,
  estimated_dose_sd numeric,
  is_unknown_dose boolean NOT NULL DEFAULT false,
  is_background_med boolean NOT NULL DEFAULT false,
  hidden_in_timeline boolean NOT NULL DEFAULT false,
  stomach_fullness text,
  source_label text NOT NULL DEFAULT '',
  external_source_id text,
  tags text[] NOT NULL DEFAULT '{}',
  volume_ml numeric,
  alcohol_beverage_type text NOT NULL DEFAULT '',
  alcohol_beverage_name text NOT NULL DEFAULT '',
  alcohol_container_volume_ml numeric,
  alcohol_abv_percent numeric CHECK (alcohol_abv_percent IS NULL OR (alcohol_abv_percent >= 0 AND alcohol_abv_percent <= 100)),
  alcohol_consumed_volume_ml numeric,
  alcohol_pure_ethanol_ml numeric,
  alcohol_ethanol_grams numeric,
  archived boolean NOT NULL DEFAULT false,
  demo boolean NOT NULL DEFAULT false,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Efeitos 0–100 =====
CREATE TABLE public.substance_effects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid REFERENCES public.substances(id) ON DELETE CASCADE,
  dose_entry_id uuid REFERENCES public.dose_entries(id) ON DELETE CASCADE,
  effect_name text NOT NULL,
  category text NOT NULL DEFAULT '',
  intensity integer NOT NULL DEFAULT 0 CHECK (intensity BETWEEN 0 AND 100),
  direction text NOT NULL DEFAULT 'aumento',
  panel text NOT NULL DEFAULT 'contextual',
  information_type text NOT NULL DEFAULT 'referencia',
  context text NOT NULL DEFAULT '',
  onset text NOT NULL DEFAULT '',
  duration text NOT NULL DEFAULT '',
  confidence text NOT NULL DEFAULT 'desconhecida',
  source_text text NOT NULL DEFAULT '',
  evidence_source_id uuid REFERENCES public.evidence_sources(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (substance_id IS NOT NULL OR dose_entry_id IS NOT NULL)
);

-- ===== Sinais vitais =====
CREATE TABLE public.orthostatic_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  protocol text NOT NULL DEFAULT '',
  symptoms text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.vital_signs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  at timestamptz NOT NULL,
  sys integer CHECK (sys IS NULL OR sys BETWEEN 30 AND 320),
  dia integer CHECK (dia IS NULL OR dia BETWEEN 10 AND 250),
  hr integer CHECK (hr IS NULL OR hr BETWEEN 15 AND 300),
  rr integer CHECK (rr IS NULL OR rr BETWEEN 2 AND 80),
  spo2 numeric CHECK (spo2 IS NULL OR spo2 BETWEEN 40 AND 100),
  temperature numeric CHECK (temperature IS NULL OR temperature BETWEEN 25 AND 45),
  glucose numeric CHECK (glucose IS NULL OR glucose BETWEEN 10 AND 1000),
  position text NOT NULL DEFAULT 'nao_informado',
  arm text NOT NULL DEFAULT '',
  method text NOT NULL DEFAULT '',
  symptoms text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  data_nature text NOT NULL DEFAULT 'medido',
  orthostatic_id uuid REFERENCES public.orthostatic_measurements(id) ON DELETE SET NULL,
  orthostatic_step integer,
  minutes_after_change numeric,
  demo boolean NOT NULL DEFAULT false,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sys IS NULL OR dia IS NULL OR dia < sys)
);

CREATE TABLE public.symptom_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  at timestamptz NOT NULL,
  symptom text NOT NULL,
  category text NOT NULL DEFAULT '',
  intensity integer CHECK (intensity IS NULL OR intensity BETWEEN 0 AND 100),
  negated boolean NOT NULL DEFAULT false,
  certainty text NOT NULL DEFAULT 'confirmado',
  data_nature text NOT NULL DEFAULT 'relatado',
  dose_entry_id uuid REFERENCES public.dose_entries(id) ON DELETE SET NULL,
  vital_sign_id uuid REFERENCES public.vital_signs(id) ON DELETE SET NULL,
  journal_entry_id uuid REFERENCES public.journal_entries(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Tolerância e perfil clínico =====
CREATE TABLE public.tolerance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  participant_kind text NOT NULL DEFAULT 'substance',
  participant_value text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'desconhecida',
  type text NOT NULL DEFAULT 'não determinada',
  effect text NOT NULL DEFAULT '',
  exposure_duration text NOT NULL DEFAULT '',
  recorded_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT '',
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.clinical_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE,
  display_name text NOT NULL DEFAULT '',
  age integer CHECK (age IS NULL OR age BETWEEN 0 AND 130),
  weight_kg numeric CHECK (weight_kg IS NULL OR weight_kg > 0),
  height_cm numeric CHECK (height_cm IS NULL OR height_cm > 0),
  cardiovascular text NOT NULL DEFAULT '',
  respiratory text NOT NULL DEFAULT '',
  renal text NOT NULL DEFAULT '',
  hepatic text NOT NULL DEFAULT '',
  neurological text NOT NULL DEFAULT '',
  psychiatric text NOT NULL DEFAULT '',
  allergies text NOT NULL DEFAULT '',
  metabolic text NOT NULL DEFAULT '',
  pregnancy_lactation text NOT NULL DEFAULT '',
  concomitant_meds text NOT NULL DEFAULT '',
  sensitivity text NOT NULL DEFAULT '',
  documented_tolerance text NOT NULL DEFAULT '',
  qt text NOT NULL DEFAULT '',
  seizures text NOT NULL DEFAULT '',
  genotype text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Interações =====
CREATE TABLE public.interaction_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  owner_substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '',
  with_label text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT '',
  interaction_types text[] NOT NULL DEFAULT '{}',
  domain text NOT NULL DEFAULT 'não classificado',
  mechanism text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'evidencia_insuficiente',
  evidence text NOT NULL DEFAULT 'nao_verificado',
  evidence_quality text NOT NULL DEFAULT 'não identificada',
  dose_relation text NOT NULL DEFAULT '',
  time_relation text NOT NULL DEFAULT '',
  route_formulation_relation text NOT NULL DEFAULT '',
  possible_benefits text NOT NULL DEFAULT '',
  possible_harms text NOT NULL DEFAULT '',
  cardiovascular_effects text NOT NULL DEFAULT '',
  respiratory_effects text NOT NULL DEFAULT '',
  neurological_effects text NOT NULL DEFAULT '',
  other_effects text NOT NULL DEFAULT '',
  clinical_relevance text NOT NULL DEFAULT '',
  modifying_factors text NOT NULL DEFAULT '',
  assessment_conduct text NOT NULL DEFAULT '',
  non_neutralization_note text NOT NULL DEFAULT '',
  caution text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT '',
  evidence_summary text NOT NULL DEFAULT '',
  limitations text NOT NULL DEFAULT '',
  "references" jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_status text NOT NULL DEFAULT 'em_revisao',
  reviewed_at date,
  archived boolean NOT NULL DEFAULT false,
  change_reason text,
  legacy_payload jsonb,
  legacy_id text, legacy_owner_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  legacy_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.interaction_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  rule_id uuid NOT NULL REFERENCES public.interaction_rules(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'substance' CHECK (kind IN ('substance','class')),
  substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  value text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.interaction_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  assessed_at timestamptz NOT NULL DEFAULT now(),
  reference_time timestamptz,
  title text NOT NULL DEFAULT '',
  dose_entry_ids uuid[] NOT NULL DEFAULT '{}',
  substance_ids uuid[] NOT NULL DEFAULT '{}',
  max_severity text NOT NULL DEFAULT 'evidencia_insuficiente',
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pendente',
  note text NOT NULL DEFAULT '',
  engine_version text NOT NULL DEFAULT '',
  legacy_id text, source_system text NOT NULL DEFAULT 'norte', import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Auditoria =====
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  table_name text NOT NULL,
  record_id uuid,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  changed_fields text[] NOT NULL DEFAULT '{}',
  reason text,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  old_j jsonb; new_j jsonb; fields text[] := '{}'; k text; owner uuid; reason text;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_j := to_jsonb(OLD) - 'legacy_payload'; END IF;
  IF TG_OP <> 'DELETE' THEN new_j := to_jsonb(NEW) - 'legacy_payload'; END IF;
  IF TG_OP = 'UPDATE' THEN
    FOR k IN SELECT jsonb_object_keys(new_j) LOOP
      IF k NOT IN ('updated_at','change_reason') AND (old_j -> k) IS DISTINCT FROM (new_j -> k) THEN
        fields := array_append(fields, k);
      END IF;
    END LOOP;
    IF array_length(fields, 1) IS NULL THEN RETURN NEW; END IF;
  END IF;
  owner := COALESCE((new_j ->> 'user_id')::uuid, (old_j ->> 'user_id')::uuid);
  reason := COALESCE(new_j ->> 'change_reason', old_j ->> 'change_reason');
  INSERT INTO public.audit_logs(user_id, table_name, record_id, action, old_data, new_data, changed_fields, reason, changed_by)
  VALUES (owner, TG_TABLE_NAME, COALESCE((new_j ->> 'id')::uuid, (old_j ->> 'id')::uuid), lower(TG_OP), old_j, new_j, fields, reason, auth.uid());
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

-- ===== Grants, RLS, políticas e gatilhos comuns =====
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'import_batches','evidence_sources','substances','substance_aliases','substance_formulations',
    'pharmacokinetic_parameters','pharmacodynamic_targets','pk_curve_profiles','pd_effect_profiles',
    'journal_entries','dose_entries','substance_effects','orthostatic_measurements','vital_signs',
    'symptom_records','tolerance_records','clinical_profiles','interaction_rules','interaction_participants',
    'interaction_assessments'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "own_select" ON public.%I FOR SELECT TO authenticated USING (auth.uid() = user_id)', t);
    EXECUTE format('CREATE POLICY "own_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id)', t);
    EXECUTE format('CREATE POLICY "own_update" ON public.%I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', t);
    EXECUTE format('CREATE POLICY "own_delete" ON public.%I FOR DELETE TO authenticated USING (auth.uid() = user_id)', t);
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()', t);
    EXECUTE format('CREATE INDEX %I ON public.%I (user_id)', t || '_user_idx', t);
  END LOOP;

  -- Importação idempotente: um ID de origem por proprietário e sistema.
  FOREACH t IN ARRAY ARRAY[
    'evidence_sources','substances','substance_formulations','pharmacokinetic_parameters','pharmacodynamic_targets',
    'pk_curve_profiles','journal_entries','dose_entries','substance_effects','vital_signs','tolerance_records',
    'clinical_profiles','interaction_rules','interaction_assessments'
  ] LOOP
    EXECUTE format('CREATE UNIQUE INDEX %I ON public.%I (user_id, source_system, legacy_id) WHERE legacy_id IS NOT NULL', t || '_legacy_uidx', t);
  END LOOP;

  -- Auditoria das entidades clínicas principais.
  FOREACH t IN ARRAY ARRAY[
    'substances','dose_entries','vital_signs','interaction_rules','journal_entries','clinical_profiles',
    'substance_effects','pharmacokinetic_parameters','pharmacodynamic_targets','pk_curve_profiles',
    'tolerance_records','evidence_sources','symptom_records','interaction_participants','substance_formulations','pd_effect_profiles'
  ] LOOP
    EXECUTE format('CREATE TRIGGER audit_row AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row()', t);
  END LOOP;
END $$;

-- Auditoria: apenas leitura pelo dono; escrita somente pelo gatilho.
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_audit_select" ON public.audit_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX audit_logs_user_time_idx ON public.audit_logs (user_id, changed_at DESC);
CREATE INDEX audit_logs_record_idx ON public.audit_logs (record_id);

-- Integridade de propriedade das referências.
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.evidence_sources FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.substance_aliases FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.substance_formulations FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','evidence_source_id:evidence_sources');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.pharmacokinetic_parameters FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','formulation_id:substance_formulations','evidence_source_id:evidence_sources');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.pharmacodynamic_targets FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','evidence_source_id:evidence_sources');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.pk_curve_profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','formulation_id:substance_formulations');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.pd_effect_profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','curve_profile_id:pk_curve_profiles','evidence_source_id:evidence_sources');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.dose_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','formulation_id:substance_formulations','session_id:journal_entries');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.substance_effects FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances','dose_entry_id:dose_entries','evidence_source_id:evidence_sources');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.vital_signs FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('orthostatic_id:orthostatic_measurements');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.symptom_records FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('dose_entry_id:dose_entries','vital_sign_id:vital_signs','journal_entry_id:journal_entries');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.tolerance_records FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.interaction_rules FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('owner_substance_id:substances');
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.interaction_participants FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('rule_id:interaction_rules','substance_id:substances');

-- Índices de consulta.
CREATE INDEX dose_entries_user_at_idx ON public.dose_entries (user_id, at DESC);
CREATE INDEX dose_entries_substance_idx ON public.dose_entries (substance_id);
CREATE INDEX dose_entries_session_idx ON public.dose_entries (session_id);
CREATE INDEX vital_signs_user_at_idx ON public.vital_signs (user_id, at DESC);
CREATE INDEX symptom_records_user_at_idx ON public.symptom_records (user_id, at DESC);
CREATE INDEX journal_entries_user_at_idx ON public.journal_entries (user_id, at DESC);
CREATE INDEX substance_effects_substance_idx ON public.substance_effects (substance_id);
CREATE INDEX pk_params_substance_idx ON public.pharmacokinetic_parameters (substance_id);
CREATE INDEX pd_targets_substance_idx ON public.pharmacodynamic_targets (substance_id);
CREATE INDEX pk_curves_substance_idx ON public.pk_curve_profiles (substance_id);
CREATE INDEX participants_rule_idx ON public.interaction_participants (rule_id);
CREATE INDEX substance_aliases_norm_idx ON public.substance_aliases (user_id, normalized);

-- ===== Visões unificadas (respeitam RLS do chamador) =====
CREATE VIEW public.exposure_events WITH (security_invoker = on) AS
  SELECT id, user_id, substance_id, substance_name, at, route, formulation, amount, unit, is_unknown_dose, is_dose_estimate, session_id
  FROM public.dose_entries WHERE archived = false;

CREATE VIEW public.clinical_timeline WITH (security_invoker = on) AS
  SELECT 'dose'::text AS kind, id, user_id, at, substance_name AS title,
         trim(both ' ' FROM concat_ws(' ', NULLIF(amount,''), NULLIF(unit,''), NULLIF(route,''))) AS detail
    FROM public.dose_entries WHERE archived = false AND hidden_in_timeline = false
  UNION ALL
  SELECT 'vital', id, user_id, at, 'Sinais vitais',
         concat_ws(' · ', CASE WHEN sys IS NOT NULL THEN sys || '/' || dia END, CASE WHEN hr IS NOT NULL THEN 'FC ' || hr END, position)
    FROM public.vital_signs
  UNION ALL
  SELECT 'symptom', id, user_id, at, symptom, CASE WHEN negated THEN 'negado' ELSE coalesce(intensity::text, '') END
    FROM public.symptom_records
  UNION ALL
  SELECT 'journal', id, user_id, at, title, left(body, 160) FROM public.journal_entries WHERE archived = false
  UNION ALL
  SELECT 'assessment', id, user_id, coalesce(reference_time, assessed_at), title, max_severity FROM public.interaction_assessments;

GRANT SELECT ON public.exposure_events TO authenticated;
GRANT SELECT ON public.clinical_timeline TO authenticated;
GRANT SELECT ON public.exposure_events TO service_role;
GRANT SELECT ON public.clinical_timeline TO service_role;

REVOKE EXECUTE ON FUNCTION public.audit_row() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_fk_ownership() FROM PUBLIC, anon, authenticated;