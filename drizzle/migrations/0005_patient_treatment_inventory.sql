-- Norte medication treatment & inventory. Additive, owner-isolated, no patient data migration.
-- Doses/exposures NEVER automatically change stock or create medication orders.
CREATE TABLE IF NOT EXISTS public.patient_medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  patient_id uuid NOT NULL REFERENCES public.clinical_patients(id) ON DELETE CASCADE,
  substance_id uuid REFERENCES public.substances(id) ON DELETE SET NULL,
  medication_name text NOT NULL CHECK (length(trim(medication_name))>0),
  indication text NOT NULL DEFAULT '',
  formulation text NOT NULL DEFAULT '',
  route text NOT NULL DEFAULT '',
  prescribed_dose text NOT NULL DEFAULT '',
  frequency text NOT NULL DEFAULT '',
  prescriber text NOT NULL DEFAULT '',
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','pausado','encerrado')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS patient_medications_patient_idx ON public.patient_medications (patient_id,status);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.patient_medications TO authenticated;
GRANT ALL ON public.patient_medications TO service_role;
ALTER TABLE public.patient_medications ENABLE ROW LEVEL SECURITY;
CREATE POLICY pm_select ON public.patient_medications FOR SELECT TO authenticated USING (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid()));
CREATE POLICY pm_insert ON public.patient_medications FOR INSERT TO authenticated WITH CHECK (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
  AND (substance_id IS NULL OR EXISTS(SELECT 1 FROM public.substances s WHERE s.id=substance_id AND s.user_id=auth.uid())));
CREATE POLICY pm_update ON public.patient_medications FOR UPDATE TO authenticated USING (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid()))
WITH CHECK (user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid())
  AND (substance_id IS NULL OR EXISTS(SELECT 1 FROM public.substances s WHERE s.id=substance_id AND s.user_id=auth.uid())));
CREATE POLICY pm_delete ON public.patient_medications FOR DELETE TO authenticated USING (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.clinical_patients p WHERE p.id=patient_id AND p.user_id=auth.uid()));
CREATE TRIGGER pm_touch BEFORE UPDATE ON public.patient_medications FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER pm_audit AFTER INSERT OR UPDATE OR DELETE ON public.patient_medications FOR EACH ROW EXECUTE FUNCTION public.audit_row();

CREATE TABLE IF NOT EXISTS public.medication_inventory_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  patient_medication_id uuid NOT NULL REFERENCES public.patient_medications(id) ON DELETE CASCADE,
  lot_code text NOT NULL DEFAULT '',
  expiry_date date,
  unit text NOT NULL DEFAULT 'comprimido(s)',
  opening_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (opening_quantity>=0),
  low_stock_threshold numeric(12,3) NOT NULL DEFAULT 0 CHECK (low_stock_threshold>=0),
  storage_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medication_inventory_lots_med_idx ON public.medication_inventory_lots(patient_medication_id);
GRANT SELECT,INSERT ON public.medication_inventory_lots TO authenticated;
GRANT ALL ON public.medication_inventory_lots TO service_role;
ALTER TABLE public.medication_inventory_lots ENABLE ROW LEVEL SECURITY;
CREATE POLICY mil_select ON public.medication_inventory_lots FOR SELECT TO authenticated USING (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.patient_medications m WHERE m.id=patient_medication_id AND m.user_id=auth.uid()));
CREATE POLICY mil_insert ON public.medication_inventory_lots FOR INSERT TO authenticated WITH CHECK (
  user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.patient_medications m WHERE m.id=patient_medication_id AND m.user_id=auth.uid()));

CREATE TABLE IF NOT EXISTS public.medication_inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  lot_id uuid NOT NULL REFERENCES public.medication_inventory_lots(id) ON DELETE CASCADE,
  delta numeric(12,3) NOT NULL CHECK(delta<>0),
  reason text NOT NULL CHECK(length(trim(reason))>0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS medication_inventory_movements_lot_idx ON public.medication_inventory_movements(lot_id);
GRANT SELECT,INSERT ON public.medication_inventory_movements TO authenticated;
GRANT ALL ON public.medication_inventory_movements TO service_role;
ALTER TABLE public.medication_inventory_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY mim_select ON public.medication_inventory_movements FOR SELECT TO authenticated USING (
  user_id=auth.uid() AND EXISTS (
    SELECT 1 FROM public.medication_inventory_lots l JOIN public.patient_medications m ON m.id=l.patient_medication_id
    WHERE l.id=lot_id AND l.user_id=auth.uid() AND m.user_id=auth.uid()));
CREATE POLICY mim_insert ON public.medication_inventory_movements FOR INSERT TO authenticated WITH CHECK (
  user_id=auth.uid() AND EXISTS (
    SELECT 1 FROM public.medication_inventory_lots l JOIN public.patient_medications m ON m.id=l.patient_medication_id
    WHERE l.id=lot_id AND l.user_id=auth.uid() AND m.user_id=auth.uid()));

-- Atomic balance check locks the lot row, protecting concurrent dispensations.
CREATE OR REPLACE FUNCTION public.guard_inventory_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE opening numeric; existing numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Inventory movement history is immutable'; END IF;
  SELECT opening_quantity INTO opening FROM public.medication_inventory_lots WHERE id=NEW.lot_id FOR UPDATE;
  IF opening IS NULL THEN RAISE EXCEPTION 'Inventory lot missing'; END IF;
  SELECT COALESCE(sum(delta),0) INTO existing FROM public.medication_inventory_movements WHERE lot_id=NEW.lot_id;
  IF opening + existing + NEW.delta < 0 THEN RAISE EXCEPTION 'Insufficient inventory balance'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER movement_balance BEFORE INSERT OR UPDATE OR DELETE ON public.medication_inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_movement();
CREATE TRIGGER movement_audit AFTER INSERT ON public.medication_inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER inventory_lot_audit AFTER INSERT ON public.medication_inventory_lots
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
