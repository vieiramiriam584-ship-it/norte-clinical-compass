export const gadForm="https://dtmcefaleia.fmrp.usp.br/old/assets/pdfs/b73d2ea25afefdd551c04433f2bd7621%29.pdf";
export function scoreGad7(values:readonly string[]){
 if(values.length!==7||values.some(v=>!["0","1","2","3"].includes(v)))return null;
 const total=values.reduce((sum,v)=>sum+Number(v),0);
 return {total,band:total>=15?"grave":total>=10?"moderada":total>=5?"leve":"mínima"};
}
