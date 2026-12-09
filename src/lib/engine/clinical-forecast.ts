/** Qualitative, source-bounded interpretation of timestamped administrations.
 * No individual concentrations, effect probabilities, sedative scores or PK from other routes.
 * Never feeds interaction severity. Read-only: no database writes.
 */
export type ClinicalDose = {
  id: string; substance_name: string; at: string; amount: number | string | null;
  unit: string | null; route: string | null; archived?: boolean | null; demo?: boolean | null;
  is_unknown_dose?: boolean | null; is_dose_estimate?: boolean | null;
};
export type ClinicalEffect = {
  name: string; experience: string; mechanism: string;
  status: "documentado" | "hipotese"; qualification: string;
};
export type ClinicalForecastGroup = {
  id: string; name: string; route: string; doseCount: number; totalMg: number | null;
  recentDoseCount:number; recentTotalMg:number|null;
  entries: { id: string; at: string; amount: string; hoursSince: number; intervalHours:number|null; timing: string }[];
  observations: string[]; effects: ClinicalEffect[]; interpretation: string;
  source: { label: string; url: string } | null;
  limitation: string;
};
export type ClinicalForecast = { groups: ClinicalForecastGroup[]; contextNotes: string[]; excludedFuture: number };

const labelMethadone = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=a36705c4-867f-41f1-94c9-78b8b31836ce";
const labelClonidine = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e446d576-3588-4c1f-90ad-45ccf2a40e47";
const labelClonazepam = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=cfa0d79a-843c-4b88-95a1-e9511d649ca1";
const labelRitalin = "https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/010187s094lbl.pdf";
const labelVenlafaxine = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=22980b32-cbae-4f37-9fc0-b47221b2c32e";
const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export function substanceFamily(name: string): string {
  const n = normalize(name);
  if (/metadon|methadon/.test(n)) return "metadona";
  if (/clonidin/.test(n)) return "clonidina";
  if (/clonazepam/.test(n)) return "clonazepam";
  if (/metilfenidat|methylphenidat|ritalin/.test(n)) return "metilfenidato";
  if (/venlafaxin/.test(n)) return "venlafaxina";
  if (/cocain|cocaine/.test(n)) return "cocaina";
  return n || "desconhecida";
}
export function routeFamily(route: string | null): string {
  const n = normalize(route ?? "");
  if (/\b(vo|oral|po)\b|bucal deglutid|per os/.test(n)) return "oral";
  if (/\b(in|nasal)\b|intranas|insuflad/.test(n)) return "intranasal";
  if (/\b(iv|intravenos|endovenos)\b/.test(n)) return "intravenosa";
  if (/sublingu/.test(n)) return "sublingual";
  return n || "não informada";
}
const effect = (name: string, experience: string, mechanism: string, status: ClinicalEffect["status"] = "documentado", qualification = ""): ClinicalEffect =>
  ({ name, experience, mechanism, status, qualification });
const templates: Record<string, { name: string; source: ClinicalForecastGroup["source"]; observations: string[]; interpretation: string; limitation: string; effects: ClinicalEffect[] }> = {
  metadona: {
    name: "Metadona", source: {label: "Rotulagem regulatória — metadona oral",url: labelMethadone},
    interpretation: "Agonismo μ-opioide, com efeito clínico dependente da concentração no sítio de ação, tolerância e exposição anterior. Doses sucessivas podem contribuir simultaneamente, mas não é válido somar picos subjetivos ou inferir intensidade sedativa pela quantidade em mg.",
    limitation: "Tmax oral populacional 1–7,5 h; meia-vida terminal 8–59 h. Efeito analgésico, ventilatório, sonolência e supressão de abstinência têm cronologias diferentes. A dose registrada não permite estimar concentração ou segurança individual.",
    observations: ["sonolência/nível de alerta", "facilidade para despertar", "respiração, especialmente durante o sono", "náusea, tontura e coordenação", "sensações ao iniciar o sono (relato livre)"],
    effects: [
      effect("Sedação e sonolência", "Pode surgir sensação de sono, relaxamento, lentificação de respostas e redução do estado de alerta.", "Agonismo μ no sistema nervoso central; intensidade variável com tolerância."),
      effect("Depressão respiratória","A ventilação pode diminuir. O pico desse efeito pode ocorrer depois do pico analgésico e persistir por mais tempo.","Agonismo μ em centros respiratórios."),
      effect("Analgesia e supressão de abstinência", "Pode haver redução da dor e de sintomas de abstinência; alívio de craving depende do contexto e do tratamento longitudinal.", "Agonismo μ-opioide e exposição sustentada."),
      effect("Tontura, náusea e miose", "Possíveis tontura, náusea e constrição pupilar, com expressão individual variável.", "Efeitos opioides centrais e autonômicos."),
      effect("Alteração perceptiva ou sensação dissociativa", "Se relatada: sensação de deslocamento do corpo, afastamento do ambiente ou experiência hipnagógica ao adormecer. O fenômeno deve ser caracterizado e registrado, não presumido.", "O antagonismo NMDA da metadona foi descrito, mas sua participação nessa vivência humana específica não está demonstrada.", "hipotese", "Não existe janela, probabilidade ou intensidade de dissociação validada para previsão por dose de metadona.")
    ]
  },
  clonazepam: {
    name: "Clonazepam", source: {label:"Rotulagem regulatória — clonazepam oral",url:labelClonazepam},
    interpretation: "Modulador alostérico positivo GABA-A. Sedação, ansiólise e prejuízo psicomotor não compartilham necessariamente tolerância ou trajetória temporal.",
    limitation: "A meia-vida não define, sozinha, a duração da sedação ou da ansiólise. Não transferir cronologia entre vias; a resposta depende de tolerância, dose e coexposição.",
    observations:["sonolência e desempenho psicomotor","ansiedade percebida","memória recente","coordenação e equilíbrio"],
    effects:[
      effect("Ansiólise possível","Pode haver redução da ansiedade e da hiperreatividade, sem relação fixa entre concentração e benefício.","Potenciação alostérica de GABA-A."),
      effect("Sonolência e lentificação","Pode provocar sono, lentificação psicomotora, dificuldade de coordenação e alterações da memória.","Depressão do SNC associada à neurotransmissão GABAérgica.")
    ]
  },
  clonidina: {
    name:"Clonidina",source:{label:"Rotulagem regulatória — clonidina IR oral",url:labelClonidine},
    interpretation:"Agonismo α2-adrenérgico central reduz descarga simpática. Redução da hiperativação, sedação e queda de pressão são desfechos distintos; a janela pressórica não deve ser usada como curva da sedação.",
    limitation:"A referência é para clonidina IR oral. Não predizer pressão, pulso ou sedação individual sem medidas.",
    observations:["sonolência e sensação de cansaço","pressão arterial e frequência cardíaca","tontura postural","hiperalerta relatado"],
    effects:[
      effect("Sonolência e relaxamento","Pode ocorrer sono, fadiga, sensação de quietude e lentificação.","Redução da atividade noradrenérgica central."),
      effect("Hipotensão e tontura","Pode ocorrer tontura ao levantar e menor tolerância ortostática.","Redução do tônus simpático e da pressão arterial.")
    ]
  },
  metilfenidato: {
    name:"Metilfenidato",source:{label:"Bula de Ritalin IR — via oral",url:labelRitalin},
    interpretation:"Inibição dos transportadores DAT/NET; possíveis mudanças em vigília, controle atencional e comportamento, com resposta variável. Benefício funcional, ativação e euforia não são equivalentes.",
    limitation:"Os dados da bula pertencem a comprimidos orais IR. Via intranasal, liberação modificada ou produto alterado exigem dados próprios; sem curva de intensidade individual.",
    observations:["foco e execução de tarefas","vigília e inquietação","apetite","frequência cardíaca e sintomas cardiovasculares","ansiedade e desconforto no fim do efeito"],
    effects:[
      effect("Atenção e vigília","Pode haver maior prontidão, melhora de foco e capacidade de persistir em tarefas; benefício clínico requer observação funcional.","Inibição DAT e NET."),
      effect("Ativação e efeitos autonômicos","Podem surgir inquietação, taquicardia, ansiedade, sudorese ou redução de apetite.","Aumento da disponibilidade catecolaminérgica."),
    ]
  },
  venlafaxina:{
    name:"Venlafaxina",source:{label:"Rotulagem regulatória — venlafaxina XR",url:labelVenlafaxine},
    interpretation:"Inibição da recaptação de serotonina e noradrenalina. Resposta antidepressiva é longitudinal: o pico plasmático de uma dose não corresponde ao pico do benefício afetivo.",
    limitation:"Via oral XR documentada; não inferir melhora do humor a partir do horário isolado de uma tomada.",
    observations:["humor e interesse ao longo de dias/semanas","náusea e sudorese","sono e ativação","pressão arterial"],
    effects:[
      effect("Resposta afetiva longitudinal","Mudanças de humor, ansiedade e anedonia são avaliadas por tendência clínica, não por curva diária de uma administração.","Adaptações à inibição de SERT/NET."),
      effect("Efeitos somáticos possíveis","Podem ocorrer náusea, sudorese, alteração de sono, agitação ou elevação pressórica.","Efeitos serotoninérgicos e noradrenérgicos.")
    ]
  },
  cocaina:{
    name:"Cocaína",source:null,
    interpretation:"Bloqueio de recaptação monoaminérgica, com ativação simpática. O perfil depende fortemente da via, formulação e composição da exposição.",
    limitation:"Para pó intranasal de composição desconhecida, dados de soluções anestésicas tópicas padronizadas não validam uma curva PK/PD individual.",
    observations:["estado de alerta e ansiedade","frequência cardíaca e pressão","dor torácica e palpitações","sono e disforia subsequente"],
    effects:[
      effect("Estimulação e alteração subjetiva","Pode ocorrer vigília, aumento da energia percebida, inquietação ou ansiedade.","Inibição de recaptação DAT/NET/SERT."),
      effect("Resposta cardiovascular","Podem ocorrer palpitações, taquicardia e elevação da pressão arterial.","Aumento da atividade catecolaminérgica periférica e central.")
    ]
  }
};
function amountOf(d:ClinicalDose):number|null{
  if(d.is_unknown_dose||d.is_dose_estimate)return null;
  const unit=normalize(d.unit??"");
  const factor=unit==="mg"?1:["mcg","µg","μg","ug"].includes(unit)?0.001:null;
  const value=typeof d.amount==="number"?d.amount:Number(d.amount);
  return factor!=null&&Number.isFinite(value)&&value>0?value*factor:null;
}
function timingFor(family:string,route:string,hoursSince:number):string {
  if(family==="metadona" && route==="oral"){
    if(hoursSince<1)return "Antes do limite inferior do Tmax oral populacional (1 h). Absorção individual indeterminada.";
    if(hoursSince<=7.5)return "Dentro da faixa populacional de Tmax oral (1–7,5 h); não significa pico clínico confirmado.";
    return "Após a faixa populacional de Tmax; exposição residual pode persistir pela eliminação prolongada.";
  }
  if(route==="não informada")return "Via ausente: impossível atribuir janela farmacocinética.";
  return "Tempo transcorrido conhecido. Sem previsão individual de pico ou duração deste efeito pela dose isolada.";
}
const describeDose=(d:ClinicalDose)=>{
 const q=d.is_unknown_dose?"quantidade desconhecida":String(d.amount??"não informada")+" "+(d.unit??"");
 return q+(d.is_dose_estimate?" (estimada)":"");
};
export function buildClinicalForecast(doses:readonly ClinicalDose[],referenceTime:number,lookbackHours=72):ClinicalForecast{
  if(!Number.isFinite(referenceTime)||!Number.isFinite(lookbackHours)||lookbackHours<=0)
    return {groups:[],contextNotes:[],excludedFuture:0};
  const recent=doses.filter(d=>!d.archived&&!d.demo&&Number.isFinite(Date.parse(d.at)));
  const excludedFuture=recent.filter(d=>Date.parse(d.at)>referenceTime).length;
  const included=recent.filter(d=>{const at=Date.parse(d.at);return at<=referenceTime&&at>=referenceTime-lookbackHours*3600000;})
    .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const grouped=new Map<string,ClinicalDose[]>();
  for(const d of included) {
    const key=substanceFamily(d.substance_name)+"::"+routeFamily(d.route);
    grouped.set(key,[...(grouped.get(key)??[]),d]);
  }
  const groups=[...grouped.entries()].map(([key,entries]):ClinicalForecastGroup=>{
    const [family,route]=key.split("::");
    const template=templates[family];
    const knownAmounts=entries.map(amountOf);
    const totalMg=knownAmounts.every(v=>v!==null)?knownAmounts.reduce<number>((sum,v)=>sum+(v??0),0):null;
    const name=template?.name??entries[0].substance_name;
    const periodEntries=entries.map((d,i)=>({id:d.id,at:d.at,amount:describeDose(d),hoursSince:(referenceTime-Date.parse(d.at))/3600000,
      intervalHours:i>0?(Date.parse(d.at)-Date.parse(entries[i-1].at))/3600000:null,
      timing:timingFor(family,route,(referenceTime-Date.parse(d.at))/3600000)}));
    const recentEntries=entries.filter(d=>Date.parse(d.at)>=referenceTime-24*3600000);
    const recentAmounts=recentEntries.map(amountOf);
    const recentTotalMg=recentAmounts.every(v=>v!==null)?recentAmounts.reduce<number>((sum,v)=>sum+(v??0),0):null;
    const repeatedDay=recentEntries.length>1;
    return {id:key,name,route,doseCount:entries.length,totalMg,recentDoseCount:recentEntries.length,recentTotalMg,
      entries:periodEntries,observations:template?.observations??["efeitos percebidos e sua cronologia","sinais vitais quando pertinentes"],
      effects:template?.effects??[],
      interpretation:(template?.interpretation??"Não há monografia qualitativa versionada para esta substância. Registros de exposição não equivalem à presença ou intensidade de efeitos.")+
        (repeatedDay?" Há mais de uma administração nas últimas 24 h; elas permanecem distintas e a exposição anterior não é zerada por uma redose.":""),
      source:route==="oral"?template?.source??null:null,
      limitation:(template?.limitation??"Ausência de referência específica de PK/PD: nenhum pico, duração ou efeito é inferido.")+(route!=="oral"&&template?.source?" Referência oral não aplicável a esta via; efeitos gerais não validam cronologia específica.":"")};
  });
  const families=new Set(groups.map(g=>g.id.split("::")[0]));
  const contextNotes:string[]=[];
  if(families.has("metadona")&&(families.has("clonazepam")||families.has("clonidina")))
    contextNotes.push("Metadona com "+[families.has("clonazepam")?"clonazepam":"",families.has("clonidina")?"clonidina":""].filter(Boolean).join(" e ")+
      " registrada(s) na janela: é pertinente revisar sedação, estado de alerta, ventilação e sinais hemodinâmicos. A simultaneidade clínica depende de vias, horários, tolerância e demais exposições; uma substância não neutraliza automaticamente o risco da outra.");
  if(families.has("metilfenidato")&&families.has("cocaina"))
    contextNotes.push("Metilfenidato e cocaína aparecem no histórico da janela. Ambas podem aumentar atividade catecolaminérgica; avaliar contexto cardiovascular, intervalo e vias. Esta lista não quantifica risco nem confirma sobreposição de efeitos.");
  return {groups,contextNotes,excludedFuture};
}

export function clinicalEffectReference(name:string,route:string){
  const family=substanceFamily(name),via=routeFamily(route);
  if(family==="metilfenidato"&&via==="intranasal")return {
    names:["Estimulação subjetiva","Euforia possível","Aumento da frequência cardíaca"],
    effects:["Estimulação e efeitos subjetivos positivos, incluindo euforia possível","Elevação da frequência cardíaca"],
    source:{label:"Estudo experimental em humanos",url:"https://pubmed.ncbi.nlm.nih.gov/12927656/"}
  };
  const template=templates[family];
  if(!template||via!=="oral"&&family!=="cocaina")return null;
  return {names:template.effects.filter(e=>e.status==="documentado").map(e=>e.name),effects:template.effects.filter(e=>e.status==="documentado").map(e=>e.experience),
    source:family==="cocaina"?{label:"NIDA · Cocaine Research Report",url:"https://nida.nih.gov/sites/default/files/1141-cocaine.pdf"}:template.source};
}
