-- PharmaCore temporal ranges: additive, nullable; never rewrite historical PK/PD values.
-- All canonical numeric durations remain in MINUTES. JSONB stores only the selected DISPLAY units.
ALTER TABLE public.pk_curve_profiles
  ADD COLUMN IF NOT EXISTS timeline_units jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS steady_state_min double precision,
  ADD COLUMN IF NOT EXISTS steady_state_max double precision,
  ADD COLUMN IF NOT EXISTS steady_state_source text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS plateau_min double precision,
  ADD COLUMN IF NOT EXISTS plateau_max double precision;
COMMENT ON COLUMN public.pk_curve_profiles.timeline_units IS
 'Map of parameter keys to s|min|h|d; numeric fields are always canonical minutes.';
COMMENT ON COLUMN public.pk_curve_profiles.steady_state_min IS
 'Time to steady state under a stated chronic regimen; NOT a single-dose effect or curve end. Minutes.';
COMMENT ON COLUMN public.pk_curve_profiles.plateau_min IS
 'Optional additional subjective plateau phase duration in minutes; not a plasma-concentration plateau.';
