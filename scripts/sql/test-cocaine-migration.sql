-- Teste de integração da migração farmacológica em PostgreSQL 16 isolado.
-- Usa esquema mínimo sem dados reais, verifica idempotência e preservação histórica.
BEGIN;
CREATE TABLE public.substances (
 id uuid PRIMARY KEY, user_id uuid, name text, source_system text,
 legacy_id text,library_slug text, archived boolean DEFAULT false,
 routes text[] DEFAULT '{}',forms text[] DEFAULT '{}',updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.substance_formulations (
 id uuid DEFAULT gen_random_uuid() PRIMARY KEY,user_id uuid,substance_id uuid,
 label text,presentation text,route text,release_type text,release_mechanism text,
 absorption_notes text,food_effect text,manipulation_cautions text,source_system text,source_text text,notes text
);
CREATE TABLE public.pk_curve_profiles (
 id uuid DEFAULT gen_random_uuid() PRIMARY KEY,user_id uuid,substance_id uuid,formulation_id uuid,
 source_system text,label text,route text,formulation text,release text,model text,
 confidence text,effect_timeline_confidence text,effect_timeline_source text DEFAULT '',
 effect_timeline_limitations text DEFAULT '',effect_onset_min double precision,
 effect_onset_max double precision,come_up_min double precision,come_up_max double precision,
 peak_duration_min double precision,peak_duration_max double precision,
 offset_duration_min double precision,offset_duration_max double precision,
 effect_duration_min double precision,effect_duration_max double precision,
 subjective_total_min double precision,subjective_total_max double precision,
 half_life_min double precision,half_life_max double precision,
 source text,limitations text,notes text,dose_scaling text,superposition_validated boolean,
 timeline_units jsonb,updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.library_substances (
 slug text PRIMARY KEY,payload jsonb,content_updated_at timestamptz DEFAULT now()
);
INSERT INTO public.substances(id,user_id,name,source_system,library_slug,routes,forms) VALUES
('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
 'Cocaína (cloridrato; intranasal)','norte_biblioteca','cocaina',ARRAY['Intranasal']::text[],ARRAY['Cloridrato']::text[]),
('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012',
 'Cocaína (cloridrato; intranasal)','manual',null,ARRAY['Oral']::text[],ARRAY['Histórica']::text[]);
INSERT INTO public.substance_formulations(user_id,substance_id,label,route) VALUES
('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Solução nasal histórica','Oral');
INSERT INTO public.pk_curve_profiles(user_id,substance_id,label,route,formulation,come_up_min,peak_duration_min)
VALUES('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Perfil antigo','Intranasal','Pó',8,9);
INSERT INTO public.library_substances(slug,payload) VALUES
('cocaina','{"name":"Cocaína (cloridrato; intranasal)","curveProfiles":[],"formulations":[]}'::jsonb);
COMMIT;

\i drizzle/migrations/0011_cocaine_two_routes_and_source_limits.sql
\i drizzle/migrations/0011_cocaine_two_routes_and_source_limits.sql

DO $$
DECLARE
  id_ref uuid := '00000000-0000-0000-0000-000000000001';
  id_user uuid := '00000000-0000-0000-0000-000000000002';
BEGIN
  IF (SELECT name FROM public.substances WHERE id=id_ref)<>'Cocaína'
   THEN RAISE EXCEPTION 'Referência não atualizada'; END IF;
  IF (SELECT name FROM public.substances WHERE id=id_user)<>'Cocaína (cloridrato; intranasal)'
   THEN RAISE EXCEPTION 'Cadastro pessoal independente alterado'; END IF;
  IF (SELECT count(*) FROM public.substance_formulations WHERE substance_id=id_ref AND label='cocaína pó intranasal')<>1
   OR (SELECT count(*) FROM public.substance_formulations WHERE substance_id=id_ref AND label='solução cocaína intravenosa')<>1
   THEN RAISE EXCEPTION 'Formulações ausentes ou duplicadas'; END IF;
  IF (SELECT count(*) FROM public.substance_formulations WHERE substance_id=id_ref AND label='Solução nasal histórica')<>1
   THEN RAISE EXCEPTION 'Apresentação histórica alterada'; END IF;
  IF (SELECT count(*) FROM public.pk_curve_profiles WHERE substance_id=id_ref AND lower(route)='intravenosa')<>1
   THEN RAISE EXCEPTION 'Perfil IV ausente ou duplicado'; END IF;
  IF (SELECT come_up_min FROM public.pk_curve_profiles WHERE substance_id=id_ref AND label='Perfil antigo')<>8
   OR (SELECT peak_duration_min FROM public.pk_curve_profiles WHERE substance_id=id_ref AND label='Perfil antigo')<>9
   THEN RAISE EXCEPTION 'Tempos pessoais foram sobrescritos'; END IF;
  IF (SELECT jsonb_array_length(payload->'formulations') FROM public.library_substances WHERE slug='cocaina')<>2
   THEN RAISE EXCEPTION 'Biblioteca global incompleta'; END IF;
END$$;
