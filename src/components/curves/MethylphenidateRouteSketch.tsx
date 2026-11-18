/** The sketch is deliberately not time-calibrated PK. No guessed intranasal Tmax. */
export function MethylphenidateRouteSketch(){
 return <div className="rounded-xl border border-border bg-card p-3">
  <h3 className="text-sm font-semibold">Metilfenidato IR: comparação apenas qualitativa entre vias</h3>
  <p className="mt-1 text-xs text-muted-foreground">Há relatos de efeitos percebidos mais rapidamente por administração intranasal não aprovada, mas falta farmacocinética humana suficiente para fixar Tmax, duração ou exposição de comprimidos por essa via. O esquema abaixo NÃO usa minutos, concentração nem dados individuais.</p>
  <svg viewBox="0 0 560 166" className="mt-2 h-40 w-full" role="img" aria-label="Esquema não calibrado: curva oral mais gradual, linha intranasal mais abrupta e incerta. Não representa previsão farmacocinética.">
   <path d="M18 140 H542" fill="none" stroke="currentColor" strokeOpacity=".35"/>
   <path d="M22 140 C75 140 95 90 150 57 C198 26 258 57 304 100 C352 137 429 140 533 140"
    fill="none" stroke="#38bdf8" strokeWidth="3"/>
   <path d="M22 140 C80 140 91 98 109 42 C123 5 138 16 157 76 C184 130 227 140 533 140"
    fill="none" stroke="#e879f9" strokeDasharray="7 5" strokeWidth="3"/>
   <text x="280" y="29" fill="#38bdf8" fontSize="14">Oral IR — referência PK</text>
   <text x="207" y="48" fill="#e879f9" fontSize="12">Intranasal — apenas hipótese de forma</text>
   <text x="26" y="160" fill="currentColor" fontSize="10" opacity=".7">Administração</text>
   <text x="400" y="160" fill="currentColor" fontSize="10" opacity=".7">Tempo não calibrado</text>
  </svg>
  <p className="text-[11px] text-amber-500">A linha intranasal não entra nos cálculos de interação, intensidade ou duração. Não é instrução de uso e não representa via aprovada.</p>
  <a href="https://www.ncbi.nlm.nih.gov/books/NBK576550/" target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline">SAMHSA — lacunas de dados por via de administração</a>
 </div>;
}
