/** Literal observations only: never feed a calculated summary back as new evidence. */
export interface ObservedCheckinStatement { field:string; label:string; text:string }
type NarrativeCheckin={notes?:unknown;sleep?:unknown};
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};

export function observedCheckinStatements(checkin:NarrativeCheckin):ObservedCheckinStatement[]{
  const sleep=record(checkin.sleep),clinical=record(sleep.clinical);
  const supplied:[string,string,unknown][]=[
    ["notes","Relato livre",checkin.notes],
    ["activity","Atividade e impacto relatados",clinical.activity],
    ["change","Mudança ou acontecimento relatado",clinical.change],
    ["effect_summary","Efeitos percebidos — relato",clinical.effect_summary],
    ["sleep.context","Descrição do sono — relato",sleep.context],
    ["sleep.confounders","Contexto informado",sleep.confounders],
    ["morning_dose_context","Contexto informado das medicações ao acordar",clinical.morning_dose_context],
    ["clinical.note","Observação clínica registrada",clinical.note],
  ];
  return supplied.flatMap(([field,label,value])=>typeof value==="string"&&value.trim()?[{field,label,text:value.trim()}]:[]);
}

export function observedCheckinText(checkin:NarrativeCheckin):string{
  return observedCheckinStatements(checkin).map(part=>part.label+": "+part.text).join("\n");
}
