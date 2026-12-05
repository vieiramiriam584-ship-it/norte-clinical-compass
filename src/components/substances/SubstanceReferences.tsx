import { normalize } from "@/lib/domain";
import { CLONIDINE_LABEL, CLONIDINE_STUDY, isClonidineName } from "@/lib/pharma/clonidine-reference";
import { METHYLPHENIDATE_NASAL_REFERENCE as JOURNAL } from "@/lib/pharma/methylphenidate-nasal-reference";

type Reference = { label:string; url:string; detail:string };
const clonidine: Reference[] = [
  {label:"DailyMed · bula de comprimidos orais",url:CLONIDINE_LABEL,detail:"Cronologia da resposta pressórica, absorção e eliminação da apresentação convencional."},
  {label:"Dollery et al. · estudo humano",url:CLONIDINE_STUDY,detail:"Dose oral única em cinco voluntários. Inclui medidas de concentração plasmática e pressão arterial em horários distintos."},
  {label:"Erowid · relatos de clonidina",url:"https://erowid.org/pharms/clonidine/",detail:"Relatos individuais sobre sono, sedação e abstinência. Servem de contexto para registrar o que a pessoa observou."},
];
const methylphenidate: Reference[] = [
  {label:"PsychonautWiki · metilfenidato",url:JOURNAL.sourceUrl,detail:"Ficha comunitária de efeitos e usos relatados. A via e a apresentação fazem parte da interpretação."},
  {label:"PsychonautWiki Journal · dados por via",url:JOURNAL.datasetUrl,detail:"O arquivo distingue via oral e intranasal. Os intervalos comunitários descrevem fases subjetivas. A concentração plasmática requer outra fonte."},
  {label:"Erowid · experiência com metilfenidato",url:"https://erowid.org/experiences/exp.php?ID=116732",detail:"Relato individual publicado sobre uso recreativo. A duração e a intensidade descritas pertencem àquela experiência."},
];

export function SubstanceReferences({name,generic}:{name:string;generic:string}) {
  const refs=[name,generic].some(isClonidineName)?clonidine:
    [name,generic].some(v=>/\b(metilfenidato|methylphenidate|ritalina?|concerta)\b/.test(normalize(v)))?methylphenidate:[];
  if (!refs.length) return null;
  return <aside className="mb-4 rounded-xl border p-4">
    <h3 className="font-semibold">Referências para interpretar esta substância</h3>
    <ul className="mt-2 space-y-3">{refs.map(ref=><li key={ref.url}>
      <a className="text-sm font-medium text-primary underline" href={ref.url} target="_blank" rel="noreferrer">{ref.label}</a>
      <p className="mt-0.5 text-xs text-muted-foreground">{ref.detail}</p>
    </li>)}</ul>
  </aside>;
}
