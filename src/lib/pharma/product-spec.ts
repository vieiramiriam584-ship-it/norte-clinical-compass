export type Provenance = "documentado" | "regra_explicita" | "personalizado" | "nao_documentado";
export interface EvidenceValue {
 value: number | null; unit: string; status: Provenance; source: string; conditions: string; reviewedAt: string;
}
export interface ProductActive {
 name: string; basis: string; displayVolumeUnit?:"mL"|"L"; strength: EvidenceValue; molarMass: EvidenceValue;
 baseMolarMass: EvidenceValue; baseName: string; baseStoichiometry: EvidenceValue;
}
export interface ProductSpec {
 version: 1; kind: "solido" | "liquido" | "adesivo" | "outro"; form: string;
 manufacturer: string; technology: string; actives: ProductActive[];
 doseVolume: EvidenceValue; patchRate: EvidenceValue; patchDuration: EvidenceValue;
 divisible: string; integrity: string; inheritance: string; review: string;
 pkModel?: unknown; [key: string]: unknown;
}
export const emptyEvidence = (unit = ""): EvidenceValue => ({value:null,unit,status:"nao_documentado",source:"",conditions:"",reviewedAt:""});
export function emptyProduct(name: string): ProductSpec {
 return {version:1,kind:"solido",form:"",manufacturer:"",technology:"",actives:[{
  name,basis:"",strength:emptyEvidence("mg"),molarMass:emptyEvidence("g/mol"),baseMolarMass:emptyEvidence("g/mol"),baseName:"",baseStoichiometry:emptyEvidence("mol/mol"),
 }],doseVolume:emptyEvidence("mL"),patchRate:emptyEvidence("mg/h"),patchDuration:emptyEvidence("h"),divisible:"não documentado",integrity:"não documentada",inheritance:"nenhuma",review:"nao_verificado"};
}
export function productSpecOf(raw: unknown, name = ""): ProductSpec {
 if (!raw || typeof raw!=="object" || Array.isArray(raw)) return emptyProduct(name);
 if(!("version" in raw)){
  const metadata=raw as Record<string,unknown>;
  return {...emptyProduct(name),...(Array.isArray(metadata.pharmacodynamicTargetIds)?{pharmacodynamicTargetIds:metadata.pharmacodynamicTargetIds}:{}),...(typeof metadata.pharmacodynamicContext==="string"?{pharmacodynamicContext:metadata.pharmacodynamicContext}:{})};
 }
 const r=raw as Partial<ProductSpec>;
 const base=emptyProduct(name);
 if(r.version!==1)return base;
 const actives=Array.isArray(r.actives)?r.actives.filter(a=>a&&typeof a==="object").map(a=>{
  const initial=base.actives[0];
  return {...initial,...a,strength:{...initial.strength,...a.strength},molarMass:{...initial.molarMass,...a.molarMass},baseMolarMass:{...initial.baseMolarMass,...a.baseMolarMass},baseStoichiometry:{...initial.baseStoichiometry,...a.baseStoichiometry}};
 }):base.actives;
 return {...base,...r,actives,doseVolume:{...base.doseVolume,...r.doseVolume},patchRate:{...base.patchRate,...r.patchRate},patchDuration:{...base.patchDuration,...r.patchDuration}};
}
export function documented(v: EvidenceValue | undefined): v is EvidenceValue & {value:number} {
 return Boolean(v && v.status==="documentado" && v.source?.trim() && typeof v.value==="number" && Number.isFinite(v.value) && v.value>0);
}
const massFactor=(unit:string)=>({mg:1,g:1000,mcg:0.001,"µg":0.001,ug:0.001} as Record<string,number>)[unit];
/**
 * Altera apenas a unidade de exibição, mantendo a massa física por unidade
 * (sólidos) ou por mL (líquidos). O denominador L/mL é exclusivamente visual;
 * o armazenamento da concentração líquida permanece normalizado por mL.
 * Uma conversão exata de unidades conserva a proveniência e a fonte.
 */
export function reunitProductStrength(
 a:ProductActive,
 nextMassUnit:string,
 nextVolumeUnit?:"mL"|"L",
):ProductActive {
 const from=massFactor(a.strength.unit),to=massFactor(nextMassUnit);
 if(!from||!to)throw Error("Unidade de massa desconhecida; conversão bloqueada.");
 return {
  ...a,
  displayVolumeUnit:nextVolumeUnit??a.displayVolumeUnit,
  strength:{
   ...a.strength,
   unit:nextMassUnit,
   value:a.strength.value===null?null:a.strength.value*from/to,
  },
 };
}
export function convertProductDose(p:ProductSpec, amount:number, from:string, to:string): {value:number|null;reason:string} {
 if(!Number.isFinite(amount)||amount<0)return {value:null,reason:"Quantidade inválida."};
 const f=massFactor(from),t=massFactor(to);
 if(f&&t)return {value:amount*f/t,reason:"Conversão de unidades de massa; não converte base/sal."};
 if(p.actives.length!==1)return {value:null,reason:"Múltiplos ativos: não existe uma única dose efetiva."};
 const a=p.actives[0];
 if(!a||!documented(a.strength)||!massFactor(a.strength.unit))return {value:null,reason:"Força por unidade/volume sem fator documentado."};
 const strength=a.strength.value*massFactor(a.strength.unit);
 if(from==="L"&&p.kind==="liquido"&&t)return {value:amount*1000*strength/t,reason:"Volume em L convertido para mL com teor documentado."};
 if(to==="L"&&p.kind==="liquido"&&f)return {value:amount*f/(1000*strength),reason:"Massa dividida pelo teor e volume convertido para L."};
 const productUnit=p.kind==="liquido"?"mL":p.kind==="solido"?"unidades":null;
 const aliases=p.kind==="solido"?["unidades","comprimidos","cápsulas"]:["mL"];
 if(productUnit&&aliases.includes(from)&&t)return {value:amount*strength/t,reason:"Força documentada: "+a.strength.source};
 if(productUnit&&f&&aliases.includes(to)){
  const count=amount*f/strength;
  if(p.kind==="solido" && Math.abs(count-Math.round(count))>1e-8 && !(p.divisible==="divisível em metades" && Math.abs(count*2-Math.round(count*2))<1e-8))return {value:null,reason:"Fracionamento desta apresentação não documentado."};
  return {value:count,reason:"Conversão inversa pela mesma força documentada."};
 }
 return {value:null,reason:"Conversão indisponível: forma, unidade ou fator incompatível. Adesivo exige taxa, duração e quantidade liberada específicas."};
}
export function molarityOf(p:ProductSpec): {value:number|null;unit:string;reason:string} {
 const a=p.actives[0];
 if(p.kind!=="liquido"||p.actives.length!==1||!a||!a.basis.trim()||!documented(a.strength)||!documented(a.molarMass)||a.molarMass.unit!=="g/mol"||!massFactor(a.strength.unit))return {value:null,unit:"mol/L",reason:"Exige força por mL, base química e massa molar documentadas da mesma espécie."};
 return {value:a.strength.value*massFactor(a.strength.unit)/a.molarMass.value,unit:"mol/L",reason:"mg/mL = g/L da espécie declarada: "+a.basis};
}
export function saltToBaseMg(a:ProductActive,mg:number):number|null {
 if(!a.baseName.trim()||!a.basis.trim()||!documented(a.molarMass)||!documented(a.baseMolarMass)||!documented(a.baseStoichiometry)||a.molarMass.unit!=="g/mol"||a.baseMolarMass.unit!=="g/mol"||a.baseStoichiometry.unit!=="mol/mol"||!Number.isFinite(mg)||mg<0)return null;
 return mg*a.baseMolarMass.value*a.baseStoichiometry.value/a.molarMass.value;
}
export function validateProduct(p:ProductSpec):string[] {
 const errors:string[]=[];
 if(!p.form.trim())errors.push("Escolha a forma farmacêutica.");
 if(!p.actives.length)errors.push("Informe ao menos um ativo.");
 for(const v of [p.doseVolume,p.patchRate,p.patchDuration]){
  if(v.value!==null&&(!Number.isFinite(v.value)||v.value<=0))errors.push("Volume, taxa e duração devem ser positivos.");
  if(v.status==="documentado"&&(!v.source.trim()||v.value==null))errors.push("Parâmetro documentado exige valor e fonte.");
 }
 for(const a of p.actives){
  if(!a.name.trim())errors.push("Ativo sem nome.");
  for(const v of [a.strength,a.molarMass,a.baseMolarMass,a.baseStoichiometry]){
   if(v.value!==null&&(!Number.isFinite(v.value)||v.value<=0))errors.push("Parâmetro deve ser positivo ou não documentado.");
   if(v.status==="documentado"&&!v.source.trim())errors.push("Valor documentado exige fonte.");
  }
 }
 return errors;
}