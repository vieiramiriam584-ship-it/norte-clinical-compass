import {it,expect} from "vitest";
import {interpretSig,totalForDay} from "@/lib/patients/regimen";
it("interpreta unidades e frequências fixas e conserva ambiguidade",()=>{
 expect(interpretSig("Tomar 2 comprimidos pela manhã")).toEqual({units:2,perDay:1});
 expect(interpretSig("Tomar 1 cápsula a cada 8 horas").perDay).toBe(3);
 expect(interpretSig("Tomar 1 cápsula 8/8h").perDay).toBe(3);
 expect(interpretSig("Tomar 2 comprimidos pela manhã se necessário").perDay).toBeNull();
});
it("agrega apenas tomadas comparáveis e realizadas",()=>{
 const now=new Date(2026,10,19,15), at=now.toISOString();
 const m={substance_id:"s",formulation:"XR",route:"Oral",start_date:"2026-11-18",end_date:null};
 const dose={...m,at,unit:"mg",amount:"150",archived:false,is_unknown_dose:false,is_dose_estimate:false};
 const result=totalForDay([dose,dose,{...dose,unit:"g"},{...dose,archived:true},{...dose,at:new Date(+now+60000).toISOString()}],m,"mg",now);
 expect(result).toEqual({total:300,count:3,unknown:1,validDate:true});
});
