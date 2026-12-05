export function PairStudy({a,b}:{a:string;b:string}) {
  const methadone=/\b(metadona|methadone)\b/i;
  const partner=methadone.test(a)?b:methadone.test(b)?a:"";
  if(/\b(metilfenidato|methylphenidate)\b/i.test(partner)){
    return <aside className="my-2 rounded border p-2 text-xs"><strong>Evidência humana de coadministração</strong>
      <p>Levin et al. acompanharam 98 adultos em manutenção com metadona por 12 semanas. O ensaio avaliou sintomas de TDAH com metilfenidato de liberação sustentada, bupropiona ou placebo.</p>
      <p className="mt-1"><strong>Questão em aberto</strong> · A magnitude da interação aguda com metilfenidato IR oral ou intranasal permanece indeterminada.</p>
      <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/16102908/" target="_blank" rel="noreferrer">Consultar o ensaio clínico</a></aside>;
  }
  if(/\b(clonazepam)\b/i.test(partner)){
    return <aside className="my-2 rounded border p-2 text-xs"><strong>Evidência regulatória para a classe</strong>
      <p>A bula da metadona descreve sedação profunda e depressão respiratória com benzodiazepínicos, classe do clonazepam. A probabilidade individual no horário selecionado permanece indeterminada.</p>
      <a className="underline" href="https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c54baaee-8ea4-45f5-a5c8-bb84cf86832f" target="_blank" rel="noreferrer">Consultar bula da metadona no DailyMed</a></aside>;
  }
  return null;
}
