ALTER TABLE public.substance_formulations ADD COLUMN IF NOT EXISTS product_spec jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.dose_entries ADD COLUMN IF NOT EXISTS product_snapshot jsonb;
ALTER TABLE public.dose_entries ADD COLUMN IF NOT EXISTS effective_dose jsonb;
CREATE OR REPLACE FUNCTION public.snapshot_exposure_product() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE f public.substance_formulations; spec jsonb; n numeric; factor numeric; basis text; active jsonb;
BEGIN
 IF TG_OP='UPDATE' AND OLD.product_snapshot IS NOT NULL THEN
  IF NEW.formulation_id IS DISTINCT FROM OLD.formulation_id OR NEW.substance_id IS DISTINCT FROM OLD.substance_id THEN RAISE EXCEPTION 'Produto histórico imutável: registre uma nova administração para outro produto.'; END IF;
  NEW.product_snapshot:=OLD.product_snapshot;
 ELSIF NEW.formulation_id IS NOT NULL THEN
  SELECT * INTO f FROM public.substance_formulations WHERE id=NEW.formulation_id AND user_id=NEW.user_id;
  IF NOT FOUND OR f.substance_id IS DISTINCT FROM NEW.substance_id THEN RAISE EXCEPTION 'Produto incompatível com a substância ou proprietário.'; END IF;
  NEW.product_snapshot:=jsonb_build_object('id',f.id,'substance_id',f.substance_id,'label',f.label,'route',f.route,'release_type',f.release_type,'release_mechanism',f.release_mechanism,'strength',f.strength,'source_text',f.source_text,'version_at',f.updated_at,'product_spec',f.product_spec);
 ELSE NEW.product_snapshot:=NULL;
 END IF;
 NEW.effective_dose:=NULL;
 IF NOT NEW.is_unknown_dose AND trim(NEW.amount) ~ '^[0-9]+([.,][0-9]+)?$' THEN
  n:=replace(trim(NEW.amount),',','.')::numeric;
  IF NEW.unit IN ('mg','g','µg','mcg','ug') THEN
   factor:=CASE NEW.unit WHEN 'g' THEN 1000 WHEN 'mg' THEN 1 ELSE 0.001 END;
   NEW.effective_dose:=jsonb_build_object('value',n*factor,'unit','mg','basis','massa registrada; base química não confirmada','provenance','regra_explicita');
  ELSE
   spec:=NEW.product_snapshot->'product_spec'; active:=spec->'actives'->0;
   IF jsonb_array_length(coalesce(spec->'actives','[]'::jsonb))=1 AND active->'strength'->>'status'='documentado' AND coalesce(active->'strength'->>'source','')<>'' AND active->'strength'->>'unit'='mg' AND active->'strength'->>'value' ~ '^[0-9]+([.][0-9]+)?$' THEN
    factor:=(active->'strength'->>'value')::numeric;
    IF (NEW.unit='mL' AND spec->>'kind'='liquido') OR (NEW.unit IN ('comprimidos','cápsulas','unidades') AND spec->>'kind'='solido') THEN
     NEW.effective_dose:=jsonb_build_object('value',n*factor,'unit','mg','basis',active->>'basis','provenance','regra_explicita','source',active->'strength'->>'source');
    END IF;
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER snapshot_product_before_write BEFORE INSERT OR UPDATE ON public.dose_entries FOR EACH ROW EXECUTE FUNCTION public.snapshot_exposure_product();
COMMENT ON COLUMN public.substance_formulations.product_spec IS 'Versioned product specification with evidence per parameter; no automatic scientific defaults.';
COMMENT ON COLUMN public.dose_entries.product_snapshot IS 'Immutable snapshot created on product-linked administration, never backfilled for historical administrations.';
COMMENT ON COLUMN public.dose_entries.effective_dose IS 'Conditional mass conversion from recorded amount or documented snapshot strength; not bioavailable dose.';