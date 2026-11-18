-- Methylphenidate: source-graded timeline annotations, independent from plasma PK.
-- Community subjective durations: https://psychonautwiki.org/wiki/Methylphenidate
-- Oral PK remains regulatory and is never overwritten by these subjective data.
-- Never alter historical dose_entries/patient records, or overwrite non-NULL user timings.
WITH target AS (
 SELECT id,user_id FROM public.substances WHERE name='Metilfenidato IR'
   AND source_system='norte_current_medications_v1' AND NOT archived
)
UPDATE public.pk_curve_profiles c SET
 effect_onset_min=COALESCE(c.effect_onset_min,30),
 effect_onset_max=COALESCE(c.effect_onset_max,60),
 come_up_min=COALESCE(c.come_up_min,20),
 come_up_max=COALESCE(c.come_up_max,45),
 peak_duration_min=COALESCE(c.peak_duration_min,60),
 peak_duration_max=COALESCE(c.peak_duration_max,90),
 offset_duration_min=COALESCE(c.offset_duration_min,45),
 offset_duration_max=COALESCE(c.offset_duration_max,60),
 after_effects_min=COALESCE(c.after_effects_min,120),
 after_effects_max=COALESCE(c.after_effects_max,360),
 subjective_total_min=COALESCE(c.subjective_total_min,150),
 subjective_total_max=COALESCE(c.subjective_total_max,240),
 timeline_units='{"tmax":"h","half_life":"h","effect_onset":"min","come_up":"min","peak_duration":"min","offset_duration":"min","after_effects":"h","subjective_total":"h"}'::jsonb || c.timeline_units,
 effect_timeline_source=CASE WHEN trim(c.effect_timeline_source)='' THEN 'https://psychonautwiki.org/wiki/Methylphenidate' ELSE c.effect_timeline_source END,
 effect_timeline_confidence=CASE WHEN trim(c.effect_timeline_source)='' THEN 'nao_verificado' ELSE c.effect_timeline_confidence END,
 effect_timeline_limitations=CASE WHEN trim(c.effect_timeline_limitations)='' THEN
   'Cronologia de efeitos subjetivos oriunda de relatos comunitários PsychonautWiki; não é estudo de PK e não prevê efeitos individuais. As faixas de estágios e duração total são referências independentes; podem não ser somáveis. Via oral IR apenas.'
   ELSE c.effect_timeline_limitations END
FROM target s WHERE c.substance_id=s.id AND lower(c.route)='oral'
 AND c.formulation='Comprimido IR' AND (c.source_system='norte_current_medications_v1' OR c.label LIKE 'Metilfenidato IR%');

-- Profile for unapproved administration of crushed IR tablet; evidence is SUBJECTIVE only.
-- Tmax, half-life, absorption rate and exposure amplitude intentionally remain NULL.
INSERT INTO public.pk_curve_profiles (
 user_id,substance_id,formulation_id,source_system,label,route,formulation,release,model,
 confidence,effect_timeline_confidence,effect_timeline_source,effect_timeline_limitations,
 effect_onset_min,effect_onset_max,come_up_min,come_up_max,peak_duration_min,peak_duration_max,
 offset_duration_min,offset_duration_max,after_effects_min,after_effects_max,
 subjective_total_min,subjective_total_max,source,limitations,notes,
 dose_scaling,superposition_validated,timeline_units
)
SELECT s.user_id,s.id,
 (SELECT f.id FROM public.substance_formulations f WHERE f.substance_id=s.id AND lower(f.route)='intranasal'
   ORDER BY (f.label='Metilfenidato Intranasal') DESC, f.created_at DESC LIMIT 1),
 'pharmacore_subjective_reference_20261118',
 'Metilfenidato IR — efeitos relatados por via intranasal; sem PK validada',
 'Intranasal','Comprimido IR — uso intranasal (não aprovado)','IR','temporal_proxy',
 'nao_verificado','nao_verificado','https://psychonautwiki.org/wiki/Methylphenidate',
 'Fonte comunitária: relatos subjetivos, sem ensaio farmacocinético confiável de comprimido intranasal. As fases da tabela não são obrigatoriamente aditivas ou compatíveis com duração total. NÃO estimar Cmax, Tmax, concentração, meia-vida nasal ou risco individual.',
 5,20,15,40,30,45,120,240,60,240,120,240,
 '','Não há parâmetros PK específicos validados para comprimido IR administrado intranasalmente.',
 'Fases PD somente informativas e não validadas. Uso intranasal de comprimidos não aprovado; risco de lesão local, eventos cardiovasculares e uso problemático.',
 'not_estimable',false,
 '{"effect_onset":"min","come_up":"min","peak_duration":"min","offset_duration":"h","after_effects":"h","subjective_total":"h"}'::jsonb
FROM public.substances s WHERE s.name='Metilfenidato IR' AND NOT s.archived
 AND s.source_system='norte_current_medications_v1'
 AND NOT EXISTS (SELECT 1 FROM public.pk_curve_profiles p WHERE p.substance_id=s.id AND lower(p.route)='intranasal');

INSERT INTO public.evidence_sources
  (user_id,substance_id,title,url,organization,study_type,data_nature,evidence_level,status,limitations,source_system)
SELECT s.user_id,s.id,'PsychonautWiki — Methylphenidate: duração subjetiva por via',
 'https://psychonautwiki.org/wiki/Methylphenidate','PsychonautWiki','Relatos comunitários',
 'referencia','muito limitada','nao_verificado',
 'Cronologia subjetiva, não PK plasmática; não foi utilizada para inferir doses, Cmax ou Tmax nasal.',
 'pharmacore_subjective_reference_20261118'
FROM public.substances s WHERE s.name='Metilfenidato IR' AND NOT s.archived
 AND s.source_system='norte_current_medications_v1'
 AND NOT EXISTS (SELECT 1 FROM public.evidence_sources e WHERE e.substance_id=s.id
 AND e.url='https://psychonautwiki.org/wiki/Methylphenidate');
