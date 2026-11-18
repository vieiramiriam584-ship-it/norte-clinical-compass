-- Source-backed steady-state time metadata for repeated-dose treatment.
-- Does NOT assert an exact steady state for methadone, which may take >5 days.
-- No dose, medication order, patient treatment or old reviewer data are overwritten.
UPDATE public.pk_curve_profiles c SET
 steady_state_min=COALESCE(c.steady_state_min,4320),
 steady_state_source=CASE WHEN trim(c.steady_state_source)='' THEN
 'https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196'
 ELSE c.steady_state_source END,
 timeline_units='{"steady_state":"d"}'::jsonb || c.timeline_units
FROM public.substances s
WHERE c.substance_id=s.id AND s.name='Metadona'
 AND c.source_system='norte_current_medications_v1' AND lower(c.route)='oral'
 AND s.source_system='norte_current_medications_v1' AND NOT s.archived;
-- Regulatory wording: steady-state and full analgesic effects NOT reached until at
-- least 3-5 days on a given dose, possibly longer. Store ONLY lower bound of 3 days.
UPDATE public.pk_curve_profiles c SET
 steady_state_max=COALESCE(c.steady_state_max,4320),
 steady_state_source=CASE WHEN trim(c.steady_state_source)='' THEN
 'https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f2f03495-12b6-457a-901f-958b9c844bfd'
 ELSE c.steady_state_source END,
 timeline_units='{"steady_state":"d"}'::jsonb || c.timeline_units
FROM public.substances s
WHERE c.substance_id=s.id AND s.name='Venlafaxina XR'
 AND c.source_system='norte_current_medications_v1' AND lower(c.route)='oral'
 AND s.source_system='norte_current_medications_v1' AND NOT s.archived;
-- Regulatory wording: venlafaxine and ODV steady state attained WITHIN 3 days
-- under repeated oral dosing. This is an upper bound, not onset of clinical response.
