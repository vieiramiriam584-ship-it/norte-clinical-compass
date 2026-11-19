-- Applied to Lovable Cloud. Additive, compatible with older clients.
ALTER TABLE public.patient_medications ADD COLUMN IF NOT EXISTS regimen jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.dose_entries ADD COLUMN IF NOT EXISTS meal_context jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.record_patient_dose(p_patient uuid,p_request uuid,p_dose jsonb,p_new_session text DEFAULT NULL)
RETURNS public.dose_entries LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  saved public.dose_entries;
  session_key uuid;
  cols text;
  vals text;
  allowed text[] := ARRAY['substance_id','formulation_id','substance_name','amount','unit','route','formulation','at','timezone','context','notes','effects','symptoms','tolerance_context','information_origin','is_dose_estimate','estimated_dose_sd','is_unknown_dose','is_background_med','hidden_in_timeline','stomach_fullness','meal_context','source_label','tags','volume_ml','alcohol_beverage_type','alcohol_beverage_name','alcohol_container_volume_ml','alcohol_abv_percent','alcohol_consumed_volume_ml','alcohol_pure_ethanol_ml','alcohol_ethanol_grams'];
BEGIN
  IF auth.uid() IS NULL OR p_request IS NULL OR NOT EXISTS
    (SELECT 1 FROM public.clinical_patients WHERE id=p_patient AND user_id=auth.uid() AND NOT archived)
    THEN RAISE EXCEPTION 'Perfil indisponível para registro.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,0));
  SELECT d.* INTO saved FROM public.dose_entries d JOIN public.patient_exposure_links l ON l.dose_entry_id=d.id
    WHERE d.id=p_request AND d.user_id=auth.uid() AND l.patient_id=p_patient;
  IF FOUND THEN RETURN saved; END IF;
  IF trim(coalesce(p_dose->>'substance_name',''))='' OR p_dose->>'at' IS NULL THEN RAISE EXCEPTION 'Informe substância e horário.'; END IF;
  session_key := nullif(p_dose->>'session_id','')::uuid;
  IF p_new_session IS NOT NULL THEN
    IF trim(p_new_session)='' THEN RAISE EXCEPTION 'Informe o nome da sessão.'; END IF;
    INSERT INTO public.journal_entries (title,at,data_nature) VALUES(trim(p_new_session),(p_dose->>'at')::timestamptz,'relatado') RETURNING id INTO session_key;
  ELSIF session_key IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE id=session_key AND user_id=auth.uid())
      OR EXISTS(SELECT 1 FROM public.dose_entries d JOIN public.patient_exposure_links l ON l.dose_entry_id=d.id WHERE d.session_id=session_key AND l.patient_id<>p_patient)) THEN
    RAISE EXCEPTION 'Sessão indisponível para este paciente.';
  END IF;
  SELECT string_agg(format('%I',k),',' ORDER BY k),string_agg(format('r.%I',k),',' ORDER BY k) INTO cols,vals
    FROM jsonb_object_keys(p_dose) k WHERE k=ANY(allowed);
  EXECUTE format('INSERT INTO public.dose_entries(id,session_id,%s) SELECT $2,$3,%s FROM jsonb_populate_record(NULL::public.dose_entries,$1) r RETURNING *',cols,vals)
    INTO saved USING p_dose,p_request,session_key;
  INSERT INTO public.patient_exposure_links(patient_id,dose_entry_id) VALUES(p_patient,saved.id);
  RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.record_patient_dose(uuid,uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_patient_dose(uuid,uuid,jsonb,text) TO authenticated;
NOTIFY pgrst,'reload schema';
