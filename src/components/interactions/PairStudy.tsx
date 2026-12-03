export function PairStudy({a,b}:{a:string;b:string}) {
  const labels=[a,b].map(s=>s.trim().toLowerCase());
  if(!labels.some(s=>/\b(metadona|methadone)\b/.test(s)) ||
     !labels.some(s=>/\b(metilfenidato|methylphenidate)\b/.test(s)))return null;
  return <aside className="my-2 rounded border p-2 text-xs"><strong>Evidência humana de coadministração</strong>
    <p>Levin et al. estudaram 98 adultos em manutenção com metadona em um ensaio de 12 semanas com metilfenidato de liberação sustentada, bupropiona ou placebo. O desfecho era resposta do TDAH. A magnitude da interação aguda com metilfenidato IR oral ou intranasal permanece indeterminada.</p>
    <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/16102908/" target="_blank" rel="noreferrer">Consultar o ensaio clínico</a></aside>;
}
