import { useId, type ReactNode } from "react";
import { Check, CloudRain, Frown, Meh, Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type JournalScale = "10" | "100";

export const MOOD_STATES = [
  { value: "bem", label: "Bem", caption: "Um momento bom", icon: Smile, color: "text-chart-4" },
  { value: "regular", label: "Regular", caption: "Nem bem, nem mal", icon: Meh, color: "text-chart-2" },
  { value: "mal", label: "Mal", caption: "Está difícil", icon: Frown, color: "text-chart-3" },
  { value: "muito_mal", label: "Muito mal", caption: "Está muito difícil", icon: CloudRain, color: "text-chart-5" },
] as const;

/** The visual choice records only the selected label; it never invents a score. */
export function MoodStatePicker({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const name = useId();
  return <fieldset className="space-y-3">
    <legend className="font-serif text-2xl font-medium tracking-tight">{label}</legend>
    <div className="grid grid-cols-4 gap-2">
      {MOOD_STATES.map(option => <label key={option.value} className="relative min-w-0 cursor-pointer">
        <input className="peer sr-only" type="radio" name={name} aria-label={option.label} value={option.value}
          checked={value === option.value} onChange={() => onChange(option.value)}/>
        <span className={cn("flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-border/70 bg-background/70 px-1.5 py-4 text-center transition-colors peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background hover:bg-muted/60", option.color)}>
          <option.icon className="size-7 sm:size-8" strokeWidth={1.5} aria-hidden="true"/>
          <span className="text-xs font-semibold text-foreground sm:text-sm">{option.label}</span>
          <span className="hidden text-[11px] text-muted-foreground sm:block">{option.caption}</span>
        </span>
        {value === option.value && <Check className="absolute right-2 top-2 size-3 text-primary" aria-hidden="true"/>}
      </label>)}
    </div>
    <div className="flex min-h-7 items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{value ? "Você pode mudar essa escolha." : "Pode deixar sem avaliação e contar com suas palavras."}</span>
      {value && <Button type="button" size="sm" variant="ghost" className="h-auto shrink-0 px-2 py-1 text-xs" onClick={() => onChange("")}>Limpar escolha</Button>}
    </div>
    {value && !MOOD_STATES.some(state => state.value === value) && <p className="text-xs text-muted-foreground">Estado registrado anteriormente: {value}. Escolha uma opção acima somente se quiser corrigir.</p>}
  </fieldset>;
}

export function JournalChoices({ label, value, options, onChange, className }: {
  label: string; value: string; options: readonly { value: string; label: string }[];
  onChange: (value: string) => void; className?: string;
}) {
  return <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value}
      className={cn("min-h-10 rounded-full border px-3.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", value === option.value ? "border-primary/60 bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground")}
      onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

export function JournalDetails({ title, description, icon, children, open, className }: {
  title: string; description?: string; icon?: ReactNode; children: ReactNode; open?: boolean; className?: string;
}) {
  return <details open={open} className={cn("group rounded-2xl border border-border/80 bg-card/40", className)}>
    <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      {icon && <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-primary" aria-hidden="true">{icon}</span>}
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{title}</span>{description && <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>}</span>
      <span aria-hidden="true" className="text-lg text-muted-foreground transition-transform group-open:rotate-45">+</span>
    </summary>
    <div className="space-y-4 border-t border-border/60 p-4">{children}</div>
  </details>;
}

export function JournalScaleToggle({ value, onChange }: { value: JournalScale; onChange: (value: JournalScale) => void }) {
  return <div className="space-y-2">
    <JournalChoices label="Escala de exibição" value={value} onChange={next => onChange(next as JournalScale)}
      options={[{ value: "10", label: "Escala 0–10" }, { value: "100", label: "Escala 0–100" }]}/>
    <p className="text-[11px] leading-relaxed text-muted-foreground">{value === "10" ? "Exibição em 0–10. Para manter o histórico, o valor é armazenado ×10 na escala original 0–100." : "Escala original do histórico: 0–100. Alternar a exibição não altera suas respostas."} Um campo vazio continua sem nota.</p>
  </div>;
}

/** Reversible display conversion. The original 0–100 representation is the only stored value. */
export function displayJournalScore(value: string, scale: JournalScale): string {
  if (!value.trim()) return "";
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? String(scale === "10" ? number / 10 : number) : value;
}

export function storedJournalScore(value: string, scale: JournalScale): string {
  if (!value.trim()) return "";
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? String(scale === "10" ? Number((number * 10).toFixed(8)) : number) : value;
}

export function JournalScoreInput({ label, value, scale, onChange, disabled }: {
  label: string; value: string; scale: JournalScale; onChange: (value: string) => void; disabled?: boolean;
}) {
  const maximum = scale === "10" ? 10 : 100;
  return <div className="flex items-center gap-2">
    <Input aria-label={label} type="number" inputMode="decimal" min="0" max={maximum} step={scale === "10" ? ".1" : "1"}
      disabled={disabled} placeholder="—" value={displayJournalScore(value, scale)}
      className="h-11 w-20 rounded-xl bg-background text-center text-lg font-medium"
      onChange={event => onChange(storedJournalScore(event.target.value, scale))}/>
    <span className="text-xs text-muted-foreground">/ {maximum}</span>
  </div>;
}
