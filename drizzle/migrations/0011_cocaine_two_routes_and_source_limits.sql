-- Cocaína: habilitar intranasal + intravenosa em fichas de referência já importadas.
-- Migração aditiva e idempotente: não toca em doses, pacientes, sintomas ou históricos.
-- Dados de efeito subjetivo são comunitários; dados PK IV são de estudos humanos pequenos.
BEGIN;

-- Atualiza apenas referências previamente geradas pelo índice, nunca cadastros independentes.
WITH target AS (
 SELECT id,user_id FROM public.substances
 WHERE NOT archived
 AND (source_system='norte_curated_index' OR legacy_id='seed-cocaine-intranasal' OR (source_system='norte_biblioteca' AND library_slug='cocaina'))
 AND (name IN ('Cocaína','Cocaína (cloridrato; intranasal)'))
)
UPDATE public.substances s SET
 name='Cocaína',
 routes=ARRAY['Intranasal','Intravenosa']::text[],
 forms=ARRAY['cocaína pó intranasal','solução cocaína intravenosa']::text[],
 updated_at=now()
FROM target t WHERE s.id=t.id
 AND (s.name <> 'Cocaína' OR s.routes IS DISTINCT FROM ARRAY['Intranasal','Intravenosa']::text[]
 OR s.forms IS DISTINCT FROM ARRAY['cocaína pó intranasal','solução cocaína intravenosa']::text[]);

WITH target AS (
 SELECT id,user_id FROM public.substances
 WHERE NOT archived AND (source_system='norte_curated_index' OR legacy_id='seed-cocaine-intranasal' OR (source_system='norte_biblioteca' AND library_slug='cocaina'))
 AND name='Cocaína'
)
INSERT INTO public.substance_formulations
 (user_id,substance_id,label,presentation,route,release_type,release_mechanism,absorption_notes,food_effect,manipulation_cautions,source_system,source_text,notes)
SELECT t.user_id,t.id,'cocaína pó intranasal','cocaína pó intranasal','Intranasal','IR',
 'Sem liberação modificada; absorção nasal variável','A vasoconstrição e o estado da mucosa podem modificar absorção.',
 'Não aplicável à via','Apenas documentação, sem instruções de preparo ou administração.',
 'pharmacore_cocaine_reference_20261123','https://pmc.ncbi.nlm.nih.gov/articles/PMC2703432/','Pureza e composição não inferíveis da aparência.'
FROM target t WHERE NOT EXISTS (
 SELECT 1 FROM public.substance_formulations f WHERE f.substance_id=t.id AND lower(f.route)='intranasal' AND f.label='cocaína pó intranasal');

WITH target AS (
 SELECT id,user_id FROM public.substances
 WHERE NOT archived AND (source_system='norte_curated_index' OR legacy_id='seed-cocaine-intranasal' OR (source_system='norte_biblioteca' AND library_slug='cocaina'))
 AND name='Cocaína'
)
INSERT INTO public.substance_formulations
 (user_id,substance_id,label,presentation,route,release_type,release_mechanism,absorption_notes,food_effect,manipulation_cautions,source_system,source_text,notes)
SELECT t.user_id,t.id,'solução cocaína intravenosa','solução cocaína intravenosa','Intravenosa','IR',
 'Sem fase de absorção extravascular','Distribuição sistêmica após administração; não é curva de absorção.',
 'Não aplicável à via','Apenas documentação; nenhuma instrução de preparo ou aplicação.',
 'pharmacore_cocaine_reference_20261123','https://pubmed.ncbi.nlm.nih.gov/2565204/','Sem dose, concentração ou Cmax inferidos.'
FROM target t WHERE NOT EXISTS (
 SELECT 1 FROM public.substance_formulations f WHERE f.substance_id=t.id
 AND lower(f.route) IN ('intravenosa','intravenous','iv') AND f.label='solução cocaína intravenosa');

-- Preserva tempos cadastrados, completando SOMENTE campos vazios.
UPDATE public.pk_curve_profiles c SET
 come_up_min=COALESCE(c.come_up_min,5),come_up_max=COALESCE(c.come_up_max,12),
 peak_duration_min=COALESCE(c.peak_duration_min,7.5),peak_duration_max=COALESCE(c.peak_duration_max,16),
 offset_duration_min=COALESCE(c.offset_duration_min,10),offset_duration_max=COALESCE(c.offset_duration_max,25),
 subjective_total_min=COALESCE(c.subjective_total_min,10),subjective_total_max=COALESCE(c.subjective_total_max,90),
 effect_timeline_source=CASE WHEN trim(c.effect_timeline_source)='' THEN 'https://psychonautwiki.org/wiki/Benzoylmethylecgonine' ELSE c.effect_timeline_source END,
 effect_timeline_confidence=CASE WHEN trim(c.effect_timeline_source)='' THEN 'nao_verificado' ELSE c.effect_timeline_confidence END,
 effect_timeline_limitations=CASE WHEN trim(c.effect_timeline_limitations)='' THEN 'Fases comunitárias descritivas, independentes, não aditivas; não são PK quantitativa.' ELSE c.effect_timeline_limitations END,
 updated_at=now()
WHERE c.substance_id IN (
 SELECT s.id FROM public.substances s WHERE (s.source_system='norte_curated_index' OR s.legacy_id='seed-cocaine-intranasal')
 AND s.name='Cocaína' AND NOT s.archived
) AND lower(c.route)='intranasal';

WITH target AS (
 SELECT id,user_id FROM public.substances
 WHERE NOT archived AND (source_system='norte_curated_index' OR legacy_id='seed-cocaine-intranasal' OR (source_system='norte_biblioteca' AND library_slug='cocaina'))
 AND name='Cocaína'
)
INSERT INTO public.pk_curve_profiles
 (user_id,substance_id,formulation_id,source_system,label,route,formulation,release,model,
 confidence,effect_timeline_confidence,effect_timeline_source,effect_timeline_limitations,
 effect_onset_min,effect_onset_max,come_up_min,come_up_max,peak_duration_min,peak_duration_max,
 offset_duration_min,offset_duration_max,effect_duration_min,effect_duration_max,
 subjective_total_min,subjective_total_max,half_life_min,half_life_max,
 source,limitations,notes,dose_scaling,superposition_validated,timeline_units)
SELECT t.user_id,t.id,
 (SELECT f.id FROM public.substance_formulations f
  WHERE f.substance_id=t.id AND lower(f.route) IN ('intravenosa','intravenous','iv') LIMIT 1),
 'pharmacore_cocaine_reference_20261123','solução cocaína intravenosa',
 'Intravenosa','solução cocaína intravenosa','IV sem absorção extravascular','temporal_proxy',
 'parcial','nao_verificado','https://psychonautwiki.org/wiki/Benzoylmethylecgonine',
 'Efeitos autorrelatados em fonte comunitária, com onset de segundos. Estudos experimentais reportam definições e tempos diferentes de início. Não é curva concentração-tempo, e fases não são necessariamente aditivas.',
 .05,.08334,1,2,2,10,1,5,5,15,5,15,19,78,
 'https://pubmed.ncbi.nlm.nih.gov/2565204/ | https://pubmed.ncbi.nlm.nih.gov/6839006/',
 'Sem Tmax de absorção IV; meia-vida variável de estudos pequenos. Sem modelo quantitativo para dose individual, exposição plasmática ou segurança.',
 'Dado toxicológico documental; sem instrução de administração.',
 'not_estimable',FALSE,
 '{"effect_onset":"min","come_up":"min","peak_duration":"min","offset_duration":"min","subjective_total":"min","half_life":"min"}'::jsonb
FROM target t WHERE NOT EXISTS (
 SELECT 1 FROM public.pk_curve_profiles p WHERE p.substance_id=t.id
 AND lower(p.route) IN ('intravenosa','intravenous','iv'));

-- Mantém a biblioteca global utilizável por novas importações; não substitui alterações pessoais.
UPDATE public.library_substances l SET
 payload=jsonb_set(jsonb_set(jsonb_set(jsonb_set(
   l.payload,'{name}','"Cocaína"'::jsonb,true),
   '{routes}','["Intranasal","Intravenosa"]'::jsonb,true),
   '{forms}','["cocaína pó intranasal","solução cocaína intravenosa"]'::jsonb,true),
   '{curveProfiles}',COALESCE(l.payload->'curveProfiles','[]'::jsonb) ||
   jsonb_build_array(jsonb_build_object(
     'id','coc-curve-intravenous-solution','label','solução cocaína intravenosa','route','Intravenosa',
     'formulation','solução cocaína intravenosa','release','IV sem absorção extravascular',
     'tmaxMin',null,'tmaxMax',null,'halfLifeMin',19,'halfLifeMax',78,
     'effectOnsetMin',0.05,'effectOnsetMax',0.08334,
     'comeUpDurationMin',1,'comeUpDurationMax',2,'peakDurationMin',2,'peakDurationMax',10,
     'offsetDurationMin',1,'offsetDurationMax',5,'subjectiveTotalMin',5,'subjectiveTotalMax',15,
     'effectDurationMin',5,'effectDurationMax',15,'doseScaling','not_estimable',
     'doseRangeMin',null,'doseRangeMax',null,'doseRangeUnit','','referenceDose',null,
     'confidence','parcial','population','Humanos em estudos pequenos, não predição individual',
     'source','https://pubmed.ncbi.nlm.nih.gov/2565204/','model','temporal_proxy',
     'effectTimelineSource','https://psychonautwiki.org/wiki/Benzoylmethylecgonine',
     'effectTimelineConfidence','nao_verificado','superpositionValidated',false,
     'limitations','Fonte comunitária para efeito; estudos humanos para meia-vida; sem Tmax de absorção ou Cmax inferidos.',
     'notes','Perfil documental, não orientação para consumo.'
   )),true),
 content_updated_at=now()
WHERE l.slug='cocaina'
 AND NOT EXISTS (
 SELECT 1 FROM jsonb_array_elements(COALESCE(l.payload->'curveProfiles','[]'::jsonb)) AS p
 WHERE p->>'id'='coc-curve-intravenous-solution');

-- Biblioteca pública é referência curada, nunca registro longitudinal. Atualiza apresentação por via
-- sem renomear apresentações históricas existentes em prontuários.
UPDATE public.library_substances l SET
 payload=jsonb_set(l.payload,'{formulations}',jsonb_build_array(
 jsonb_build_object(
   'id','coc-form-1','route','Intranasal','presentation','cocaína pó intranasal',
   'releaseMechanism','Sem liberação modificada; absorção nasal variável',
   'absorptionNotes','A absorção nasal pode ser alterada por vasoconstrição, mucosa e composição.',
   'foodEffect','Não aplicável à via',
   'manipulationCautions','Formulação documental; não é instrução de consumo.',
   'source','https://pmc.ncbi.nlm.nih.gov/articles/PMC9032145/'),
 jsonb_build_object(
   'id','coc-form-2','route','Intravenosa','presentation','solução cocaína intravenosa',
   'releaseMechanism','Sem fase de absorção extravascular',
   'absorptionNotes','Via IV possui distribuição inicial, não Ka extravascular.',
   'foodEffect','Não aplicável à via',
   'manipulationCautions','Formulação documental; não inclui técnica de aplicação ou preparo.',
   'source','https://pubmed.ncbi.nlm.nih.gov/2565204/')
 ),true),
 content_updated_at=now()
WHERE l.slug='cocaina';

COMMIT;
