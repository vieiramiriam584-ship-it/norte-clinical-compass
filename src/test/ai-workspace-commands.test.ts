import {describe,expect,it} from "vitest";
import type { Workspace } from "@/lib/db/workspace";
import { referenceWorkspace } from "./fixtures/workspace";
import { toAppData } from "@/lib/db/adapter";
import { hasReviewedSource, interactionTargets, targetCatalog, validatedEdits, type ClinicalPlan } from "@/lib/ai/workspace-commands";

function workspace():Workspace{
 const ws:Workspace=referenceWorkspace();
 ws.rules=[];ws.participants=[];ws.substances=[];
 ws.substances=[
  {id:"meth",name:"Metadona",generic:"Metadona",archived:false,mechanism:"agonista MOR",notes:"",updated_at:"2026-11-20",synonyms:[],brands:[],subclasses:[],forms:[],routes:[],targets:[],release:[],tags:[],source_links:[],pk_events:[],pk_props:{},safety:{},advanced:{},custom:[]} as never,
  {id:"clon",name:"Clonidina",generic:"Clonidina",archived:false,mechanism:"agonista alfa-2",notes:"",updated_at:"2026-11-20",synonyms:[],brands:[],subclasses:[],forms:[],routes:[],targets:[],release:[],tags:[],source_links:[],pk_events:[],pk_props:{},safety:{},advanced:{},custom:[]} as never,
 ];
 ws.pkParams=[{id:"pk-1",parameter:"meia-vida",value_numeric:null,source_text:"",updated_at:"2026-11-20"} as never];
 return ws;
}
const base:ClinicalPlan={kind:"interaction",explanation:"Síntese farmacológica",substanceIds:["meth","clon"],targetTable:"",targetId:"",changes:[{field:"mechanism",value:"Convergência sedativa possível."}],references:[],uncertainty:""};
describe("assistente de edição clínica",()=>{
 it("resolve substâncias pelo ID, não pelo texto, e reutiliza par sem duplicar",()=>{
  const ws=workspace();
  expect(interactionTargets(base,ws).existing).toBeUndefined();
  ws.rules.push({id:"rule-1",archived:false,source_system:"norte_ai",review_status:"revisado"} as never);
  ws.participants.push({id:"p1",rule_id:"rule-1",kind:"substance",substance_id:"meth",value:"Metadona"} as never);
  ws.participants.push({id:"p2",rule_id:"rule-1",kind:"substance",substance_id:"clon",value:"Clonidina"} as never);
  expect(interactionTargets(base,ws).existing?.id).toBe("rule-1");
  expect(()=>interactionTargets({...base,substanceIds:["meth","meth"]},ws)).toThrow();
  expect(()=>interactionTargets({...base,substanceIds:["meth","nao-cadastrada"]},ws)).toThrow();
 });
 it("permite edição controlada de campos e bloqueia propriedade e parâmetros sem fonte",()=>{
  const ws=workspace();
  const catalog=targetCatalog(ws);
  expect(catalog.find(c=>c.id==="meth")?.fields).toContain("mechanism");
  expect(catalog.find(c=>c.id==="meth")?.fields).not.toContain("user_id");
  const edit:ClinicalPlan={...base,kind:"edit",substanceIds:[],targetTable:"substances",targetId:"meth",changes:[{field:"mechanism",value:"agonismo MOR"}]};
  expect(validatedEdits(edit,ws).patch.mechanism).toBe("agonismo MOR");
  expect(()=>validatedEdits({...edit,changes:[{field:"user_id",value:"malicioso"}]},ws)).toThrow();
  const pk:ClinicalPlan={...edit,targetTable:"pharmacokinetic_parameters",targetId:"pk-1",changes:[{field:"value_numeric",value:"12"}]};
  expect(()=>validatedEdits(pk,ws)).toThrow(/fonte/);
  expect(validatedEdits({...pk,changes:[...pk.changes,{field:"source_text",value:"Estudo identificado"}]},ws).patch.value_numeric).toBe(12);
 });
 it("só trata fonte regulatória real como base para revisão documental",()=>{
  expect(hasReviewedSource(base)).toBe(false);
  expect(hasReviewedSource({...base,references:[{title:"Artigo",url:"https://europepmc.org/article/MED/12",excerpt:"Resumo",grade:"resumo_bibliografico"}]})).toBe(false);
  expect(hasReviewedSource({...base,references:[{title:"SmPC",url:"https://www.medicines.org.uk/emc/product/6681/smpc",excerpt:"Seção 4.5",grade:"documento_regulatorio"}]})).toBe(true);
 });
 it("o motor ignora o rascunho de IA e utiliza somente a regra finalizada",()=>{
  const ws=workspace();
  ws.rules.push({id:"rule-1",archived:false,source_system:"norte_ai",review_status:"rascunho",
    with_label:"Clonidina",evidence:"parcial",interaction_types:[],severity:"atencao"} as never);
  ws.participants.push({id:"p1",rule_id:"rule-1",kind:"substance",substance_id:"meth",value:"Metadona",position:0} as never);
  ws.participants.push({id:"p2",rule_id:"rule-1",kind:"substance",substance_id:"clon",value:"Clonidina",position:1} as never);
  expect(toAppData(ws).interactionRules?.some(r=>r.id==="rule-1")).toBe(false);
  ws.rules[0].review_status="revisado";
  expect(toAppData(ws).interactionRules?.some(r=>r.id==="rule-1")).toBe(true);
 });
});
