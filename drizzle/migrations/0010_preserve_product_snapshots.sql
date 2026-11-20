CREATE OR REPLACE FUNCTION public.snapshot_exposure_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE f public.substance_formulations; spec jsonb; n numeric; factor numeric; basis text; active jsonb;
BEGIN
 IF TG_OP='UPDATE' AND OLD.product_snapshot IS NULL AND NEW.formulation_id IS NOT DISTINCT FROM OLD.formulation_id THEN
  NEW.product_snapshot:=NULL;
 ELSIF TG_OP='UPDATE' AND OLD.product_snapshot IS NOT NULL THEN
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
   IF jsonb_array_length(coalesce(spec->'actives','[]'::jsonb))=1 AND active->'strength'->>'status'='documentado' AND coalesce(active->'strength'->>'source','')<>'' AND active->'strength'->>'unit' IN ('mg','g','µg','mcg','ug') AND active->'strength'->>'value' ~ '^[0-9]+([.][0-9]+)?$' THEN
    factor:=(active->'strength'->>'value')::numeric * CASE active->'strength'->>'unit' WHEN 'mg' THEN 1 WHEN 'g' THEN 1000 ELSE 0.001 END;
    IF factor>0 AND ((NEW.unit IN ('L','mL') AND spec->>'kind'='liquido') OR (NEW.unit IN ('comprimidos','cápsulas','unidades') AND spec->>'kind'='solido')) THEN
     NEW.effective_dose:=jsonb_build_object('value',n*factor*(CASE WHEN NEW.unit='L' THEN 1000 ELSE 1 END),'unit','mg','basis',active->>'basis','provenance','regra_explicita','source',active->'strength'->>'source');
    END IF;
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $function$
;
