import test from "node:test";
import assert from "node:assert/strict";
import {pkValid,proxyFraction,graphWindow,temporalPairWarnings,conversion} from "../src/lib/pharmacology.js";

const oral={key:"mph_oral",route_approved:true,model_status:"pk_referencia_populacional",tmax_low_h:1,tmax_high_h:2,half_life_low_h:2,half_life_high_h:2,source_pk:"https://www.medicines.org.uk/emc/product/15987/smpc"};
const nasal={key:"mph_nasal",route_approved:false,model_status:"sem_pk_quantitativa",source_subjective:"https://psychonautwiki.org/wiki/Methylphenidate"};

test("a via intranasal não recebe modelo plasmático da oral",()=>{
 assert.equal(pkValid(oral),true);
 assert.equal(pkValid(nasal),false);
 assert.equal(proxyFraction(nasal,1),null);
 assert.equal(proxyFraction(oral,-1),null);
 assert.equal(proxyFraction(oral,1.5),1);
});
test("a janela Auto não concentra administrações recentes em um pequeno canto",()=>{
 const t=Date.parse("2026-11-18T16:00:00Z");
 const xs=[{administered_at:"2026-11-18T11:20:00Z"},{administered_at:"2026-11-18T12:52:00Z"},{administered_at:"2026-11-18T14:29:00Z"}];
 const w=graphWindow(xs,t,"auto");
 const positions=xs.map(e=>(Date.parse(e.administered_at)-w.start)/(w.end-w.start));
 assert(positions[0]>0.02&&positions[2]<0.98);
 assert(positions[2]-positions[0]>0.30);
});
test("três administrações de uma molécula não são três substâncias",()=>{
 const t=Date.parse("2026-11-18T16:00:00Z");
 const ex=[
 {substance_key:"methylphenidate",profile_key:"mph_oral",administered_at:"2026-11-18T11:20:00Z"},
 {substance_key:"methylphenidate",profile_key:"mph_nasal",administered_at:"2026-11-18T12:52:00Z"},
 {substance_key:"methylphenidate",profile_key:"mph_oral",administered_at:"2026-11-18T14:29:00Z"}
 ];
 const r=temporalPairWarnings(ex,[],[],[oral,nasal],t);
 assert.equal(r.administrations,3);
 assert.equal(r.distinct,1);
 assert.equal(r.redoses[0].count,3);
 assert.equal(r.alerts.length,0);
});
test("a avaliação temporal não inclui todas as administrações antigas indefinidamente",()=>{
 const t=Date.parse("2026-11-18T16:00:00Z");
 const ex=[{substance_key:"methylphenidate",profile_key:"mph_nasal",administered_at:"2026-11-09T11:20:00Z"}];
 const r=temporalPairWarnings(ex,[],[],[oral,nasal],t);
 assert.equal(r.administrations,0);
});
test("microgramas e miligramas convertidos sem erro",()=>{
 assert.equal(conversion(0.1,"mg","µg"),100);
 assert.equal(conversion(100,"µg","mg"),0.1);
});