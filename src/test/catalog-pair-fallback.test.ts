import {describe,expect,it} from "vitest";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import {findPairRules} from "@/lib/pharma/interaction-rules";
import type {AppData} from "@/lib/pharma/types";

describe("interações de referência nas fichas pessoais",()=>{
  const catalog=buildReferenceSubstances();
  const cocaine=catalog.find(s=>s.interactions.some(r=>r.id==="coc-int-methadone"))!;
  const methadone=catalog.find(s=>s.name.toLowerCase().includes("metadona"))!;
  const data={interactionRules:[],knowledgeTerms:[]} as unknown as AppData;
  it("reconhece o par sem revisão salva e preserva a fonte",()=>{
    const matches=findPairRules({...cocaine,id:"local-a",interactions:[]},{...methadone,id:"local-b",interactions:[]},data);
    expect(matches.find(r=>r.id==="coc-int-methadone")?.source).toBeTruthy();
  });
  it("não transfere regras para uma ficha sem identidade correspondente",()=>{
    const unknown={...methadone,id:"local-b",name:"Ficha B",generic:"",interactions:[]};
    expect(findPairRules({...cocaine,id:"local-a",interactions:[]},unknown,data)).toHaveLength(0);
  });
});
