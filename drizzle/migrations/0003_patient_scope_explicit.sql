-- Norte clinical patient isolation v1. Additive: existing Fracton records stay UNASSIGNED.
-- Do not populate linkage by dates, names, assumptions or shared account membership.
CREATE TABLE IF NOT EXISTS public.clinical_patients (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 code text NOT NULL,
 display_label text NOT NULL DEFAULT '',
 age integer CHECK (age IS NULL OR (age BETWEEN 0 AND 125)),
 psychiatric text NOT NULL DEFAULT '',
 confirmed_diagnoses jsonb NOT NULL DEFAULT '[]'::jsonb,
 neurodevelopmental text NOT NULL DEFAULT '',
 cognitive_baseline text NOT NULL DEFAULT '',
 substance_use_history text NOT NULL DEFAULT '',
 current_treatment text NOT NULL DEFAULT '',
 risk_history text NOT NULL DEFAULT '',
 safety_plan text NOT NULL DEFAULT '',
 care_notes text NOT NULL DEFAULT '',
 archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id, code),
 CONSTRAINT patient_code_nonempty CHECK(length(trim(code)) BETWEEN 1 AND 80)
);
CREATE INDEX IF NOT EXISTS clinical_patients_owner_idx ON public.clinical_patients (user_id, created_at DESC);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.clinical_patients TO authenticated;
GRANT ALL ON public.clinical_patients TO service_role;
ALTER TABLE public.clinical_patients ENABLE ROW LEVEL SECURITY;
CREATE POLICY patients_select ON public.clinical_patients FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY patients_insert ON public.clinical_patients FOR INSERT TO authenticated WITH CHECK (user_id=auth.uid());
CREATE POLICY patients_update ON public.clinical_patients FOR UPDATE TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());
CREATE POLICY patients_delete ON public.clinical_patients FOR DELETE TO authenticated USING (user_id=auth.uid());
CREATE TRIGGER patient_touch BEFORE UPDATE ON public.clinical_patients FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER patient_audit AFTER INSERT OR UPDATE OR DELETE ON public.clinical_patients FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Explicit linkage only. A historical exposure can belong to one patient at most.
CREATE TABLE IF NOT EXISTS public.patient_exposure_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 patient_id uuid NOT NULL REFERENCES public.clinical_patients(id) ON DELETE CASCADE,
 dose_entry_id uuid NOT NULL UNIQUE REFERENCES public.dose_entries(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS patient_exposure_links_patient_idx ON public.patient_exposure_links(patient_id);
GRANT SELECT,INSERT,DELETE ON public.patient_exposure_links TO authenticated;
GRANT ALL ON public.patient_exposure_links TO service_role;
ALTER TABLE public.patient_exposure_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY patient_exposures_select ON public.patient_exposure_links FOR SELECT TO authenticated USING
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
 AND EXISTS(SELECT 1 FROM public.dose_entries d WHERE d.id=dose_entry_id AND d.user_id=auth.uid()));
CREATE POLICY patient_exposures_insert ON public.patient_exposure_links FOR INSERT TO authenticated WITH CHECK
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
 AND EXISTS(SELECT 1 FROM public.dose_entries d WHERE d.id=dose_entry_id AND d.user_id=auth.uid()));
CREATE POLICY patient_exposures_delete ON public.patient_exposure_links FOR DELETE TO authenticated USING
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid()));
CREATE TRIGGER patient_exposure_audit AFTER INSERT OR DELETE ON public.patient_exposure_links FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE TABLE IF NOT EXISTS public.patient_checkin_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 patient_id uuid NOT NULL REFERENCES public.clinical_patients(id) ON DELETE CASCADE,
 checkin_id uuid NOT NULL UNIQUE REFERENCES public.checkins(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS patient_checkin_links_patient_idx ON public.patient_checkin_links(patient_id);
GRANT SELECT,INSERT,DELETE ON public.patient_checkin_links TO authenticated;
GRANT ALL ON public.patient_checkin_links TO service_role;
ALTER TABLE public.patient_checkin_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY patient_checkins_select ON public.patient_checkin_links FOR SELECT TO authenticated USING
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
 AND EXISTS(SELECT 1 FROM public.checkins c WHERE c.id=checkin_id AND c.user_id=auth.uid()));
CREATE POLICY patient_checkins_insert ON public.patient_checkin_links FOR INSERT TO authenticated WITH CHECK
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
 AND EXISTS(SELECT 1 FROM public.checkins c WHERE c.id=checkin_id AND c.user_id=auth.uid()));
CREATE POLICY patient_checkins_delete ON public.patient_checkin_links FOR DELETE TO authenticated USING
 (user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid()));
CREATE TRIGGER patient_checkin_audit AFTER INSERT OR DELETE ON public.patient_checkin_links FOR EACH ROW EXECUTE FUNCTION public.audit_row();
