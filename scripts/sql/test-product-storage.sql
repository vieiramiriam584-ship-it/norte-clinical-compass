-- Disposable CI database. All fixtures and DDL roll back.
BEGIN;
CREATE TABLE public.substance_formulations(id uuid PRIMARY KEY,substance_id uuid,user_id uuid,label text,route text,release_type text,release_mechanism text,strength text,source_text text,updated_at timestamptz);
CREATE TABLE public.dose_entries(id integer PRIMARY KEY,formulation_id uuid,substance_id uuid,user_id uuid,is_unknown_dose boolean,amount text,unit text);
INSERT INTO public.substance_formulations VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','Produto teste','Oral','IR','','','Caso sintético',now());
INSERT INTO public.dose_entries SELECT 1,id,substance_id,user_id,false,'2','mL' FROM public.substance_formulations;
\ir ../../drizzle/migrations/0003_formulation_products_and_immutable_exposure.sql
\ir ../../drizzle/migrations/0010_preserve_product_snapshots.sql
UPDATE public.substance_formulations SET product_spec='{"kind":"liquido","version":1,"actives":[{"basis":"A","strength":{"unit":"µg","value":500,"status":"documentado","source":"fixture"}}]}';
UPDATE public.dose_entries SET amount='3' WHERE id=1;
INSERT INTO public.dose_entries(id,formulation_id,substance_id,user_id,is_unknown_dose,amount,unit) SELECT 2,id,substance_id,user_id,false,'2','mL' FROM public.substance_formulations;
UPDATE public.substance_formulations SET label='Nova versão',product_spec='{}';
UPDATE public.dose_entries SET amount='4' WHERE id=2;
DO $$ BEGIN
 IF (SELECT product_snapshot IS NOT NULL FROM public.dose_entries WHERE id=1) THEN RAISE EXCEPTION 'Retroactive snapshot'; END IF;
 IF (SELECT product_snapshot->>'label' FROM public.dose_entries WHERE id=2) IS DISTINCT FROM 'Produto teste' THEN RAISE EXCEPTION 'Unstable snapshot'; END IF;
 IF (SELECT (effective_dose->>'value')::numeric FROM public.dose_entries WHERE id=2) IS DISTINCT FROM 2::numeric THEN RAISE EXCEPTION 'Unexpected dose'; END IF;
END $$;
ROLLBACK;
