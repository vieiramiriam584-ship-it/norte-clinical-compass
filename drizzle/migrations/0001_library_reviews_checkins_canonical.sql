-- ===== Biblioteca global de conhecimento farmacológico (somente leitura para usuários) =====
CREATE TABLE public.library_substances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  generic text NOT NULL DEFAULT '',
  drug_class text NOT NULL DEFAULT '',
  categories text[] NOT NULL DEFAULT '{}',
  synonyms text[] NOT NULL DEFAULT '{}',
  brands text[] NOT NULL DEFAULT '{}',
  summary text NOT NULL DEFAULT '',
  completeness text NOT NULL DEFAULT 'parcial',
  missing text[] NOT NULL DEFAULT '{}',
  payload jsonb NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  version integer NOT NULL DEFAULT 1,
  content_updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.library_substances TO authenticated;
GRANT ALL ON public.library_substances TO service_role;
ALTER TABLE public.library_substances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "library_read" ON public.library_substances FOR SELECT TO authenticated USING (true);

CREATE TABLE public.library_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_key text NOT NULL UNIQUE,
  participant_slugs text[] NOT NULL,
  title text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'evidencia_insuficiente',
  payload jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.library_interactions TO authenticated;
GRANT ALL ON public.library_interactions TO service_role;
ALTER TABLE public.library_interactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "library_read" ON public.library_interactions FOR SELECT TO authenticated USING (true);

-- ===== Revisão por usuário de cada ficha global =====
CREATE TABLE public.library_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  library_id uuid NOT NULL REFERENCES public.library_substances(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'nao_revisado',
  notes text NOT NULL DEFAULT '',
  substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  library_version integer,
  reviewed_at timestamptz,
  change_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, library_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_reviews TO authenticated;
GRANT ALL ON public.library_reviews TO service_role;
ALTER TABLE public.library_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_select" ON public.library_reviews FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_insert" ON public.library_reviews FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_update" ON public.library_reviews FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_delete" ON public.library_reviews FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX library_reviews_user_idx ON public.library_reviews (user_id);
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.library_reviews FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.library_reviews FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('substance_id:substances');
CREATE TRIGGER audit_row AFTER INSERT OR UPDATE OR DELETE ON public.library_reviews FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Estado de revisão da ficha pessoal (cópias da biblioteca começam em revisão; fichas próprias existentes ficam aprovadas).
ALTER TABLE public.substances ADD COLUMN review_status text NOT NULL DEFAULT 'aprovado';
ALTER TABLE public.substances ADD COLUMN library_slug text;

-- ===== Check-ins =====
CREATE TABLE public.checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  timezone text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'rapido',
  overall text NOT NULL DEFAULT '',
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  sleep jsonb NOT NULL DEFAULT '{}'::jsonb,
  certainty text NOT NULL DEFAULT 'relatado',
  dose_entry_id uuid REFERENCES public.dose_entries(id) ON DELETE SET NULL,
  related_dose_ids uuid[] NOT NULL DEFAULT '{}',
  vital_sign_id uuid REFERENCES public.vital_signs(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  change_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checkins TO authenticated;
GRANT ALL ON public.checkins TO service_role;
ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_select" ON public.checkins FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_insert" ON public.checkins FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_update" ON public.checkins FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_delete" ON public.checkins FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX checkins_user_at_idx ON public.checkins (user_id, at DESC);
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.checkins FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.checkins FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('dose_entry_id:dose_entries','vital_sign_id:vital_signs');
CREATE TRIGGER audit_row AFTER INSERT OR UPDATE OR DELETE ON public.checkins FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Sintomas registrados num check-in ficam em symptom_records, vinculados a ele.
ALTER TABLE public.symptom_records ADD COLUMN checkin_id uuid REFERENCES public.checkins(id) ON DELETE CASCADE;
DROP TRIGGER IF EXISTS fk_owner ON public.symptom_records;
CREATE TRIGGER fk_owner BEFORE INSERT OR UPDATE ON public.symptom_records FOR EACH ROW EXECUTE FUNCTION public.enforce_fk_ownership('dose_entry_id:dose_entries','vital_sign_id:vital_signs','journal_entry_id:journal_entries','checkin_id:checkins');
CREATE INDEX symptom_records_checkin_idx ON public.symptom_records (checkin_id);

-- ===== Identidade canônica das interações (independe da ordem dos participantes) =====
ALTER TABLE public.interaction_rules ADD COLUMN canonical_key text;
ALTER TABLE public.interaction_rules ADD COLUMN merged_into_id uuid REFERENCES public.interaction_rules(id) ON DELETE SET NULL;
CREATE INDEX interaction_rules_canonical_idx ON public.interaction_rules (user_id, canonical_key);

-- Backfill: chave a partir dos participantes já gravados (2+ participantes distintos).
WITH k AS (
  SELECT rule_id,
         string_agg(DISTINCT CASE WHEN substance_id IS NOT NULL THEN 's:' || substance_id::text ELSE 'c:' || lower(trim(value)) END, '+' ORDER BY CASE WHEN substance_id IS NOT NULL THEN 's:' || substance_id::text ELSE 'c:' || lower(trim(value)) END) AS ck,
         count(DISTINCT CASE WHEN substance_id IS NOT NULL THEN 's:' || substance_id::text ELSE 'c:' || lower(trim(value)) END) AS n
  FROM public.interaction_participants GROUP BY rule_id
)
UPDATE public.interaction_rules r SET canonical_key = k.ck FROM k WHERE k.rule_id = r.id AND k.n >= 2;

-- Duplicatas já existentes: a mais antiga permanece ativa; as demais são arquivadas e vinculadas (dados preservados).
WITH ranked AS (
  SELECT id, first_value(id) OVER (PARTITION BY user_id, canonical_key ORDER BY created_at, id) AS keep_id,
         row_number() OVER (PARTITION BY user_id, canonical_key ORDER BY created_at, id) AS rn
  FROM public.interaction_rules WHERE canonical_key IS NOT NULL AND archived = false
)
UPDATE public.interaction_rules r SET archived = true, merged_into_id = ranked.keep_id, change_reason = 'Unificada: mesma combinação canônica'
FROM ranked WHERE ranked.id = r.id AND ranked.rn > 1;

-- Uma única regra ativa por combinação canônica e por usuário.
CREATE UNIQUE INDEX interaction_rules_canonical_active_uidx ON public.interaction_rules (user_id, canonical_key) WHERE canonical_key IS NOT NULL AND archived = false;
