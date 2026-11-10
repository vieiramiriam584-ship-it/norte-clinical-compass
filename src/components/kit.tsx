// Componentes visuais compartilhados por todos os módulos.
import { useState, type ReactNode } from "react";
import { AlertTriangle, Inbox, Loader2, Siren } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { DATA_NATURES, intensityLabel, qualityLabel, severityLabel } from "@/lib/domain";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 border-b border-border pb-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold leading-tight md:text-4xl">{title}</h1>
        {description && <div className="mt-2 max-w-3xl text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, description, actions, children, className }: { title?: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("card-lab animate-rise p-4 md:p-5", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-xl font-semibold">{title}</h2>}
            {description && <div className="mt-0.5 text-xs text-muted-foreground">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "warn" | "danger" }) {
  return (
    <div className={cn("card-lab p-4", tone === "warn" && "border-sev-attention", tone === "danger" && "border-emergency")}>
      <p className="eyebrow">{label}</p>
      <p className="font-data mt-1 text-3xl font-medium">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const SEV_CLASS: Record<string, string> = {
  informativa: "bg-sev-info/15 text-sev-info border-sev-info/40",
  atencao: "bg-sev-attention/20 text-warning-foreground border-sev-attention/60",
  moderada: "bg-sev-moderate/15 text-sev-moderate border-sev-moderate/50",
  grave: "bg-sev-severe/15 text-sev-severe border-sev-severe/50",
  potencialmente_critica: "bg-sev-critical text-emergency-foreground border-sev-critical",
  evidencia_insuficiente: "bg-sev-insufficient/15 text-muted-foreground border-sev-insufficient/40",
};
export function SeverityBadge({ severity }: { severity: string }) {
  return <Badge variant="outline" className={cn("font-data text-[11px] uppercase tracking-wide", SEV_CLASS[severity] ?? SEV_CLASS.evidencia_insuficiente)}>{severityLabel(severity)}</Badge>;
}

export function NatureBadge({ nature }: { nature: string }) {
  const label = DATA_NATURES.find((n) => n.value === nature)?.label ?? nature;
  const tone = nature === "medido" ? "border-primary/40 text-primary" : nature === "nao_confirmado" || nature === "inferido" ? "border-sev-attention/60 text-warning-foreground" : "border-border text-muted-foreground";
  return <Badge variant="outline" className={cn("font-data text-[10px] uppercase", tone)}>{label}</Badge>;
}

export function QualityBadge({ status }: { status: string }) {
  const tone = status === "completa" || status === "atualizada" ? "border-success/50 text-success" : status === "precisa_revisao" ? "border-sev-moderate/50 text-sev-moderate" : "border-border text-muted-foreground";
  return <Badge variant="outline" className={cn("text-[11px]", tone)}>{qualityLabel(status)}</Badge>;
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 py-10 text-center">
      <Inbox className="mb-3 size-6 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      {description && <div className="mt-1 max-w-md text-sm text-muted-foreground">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = "Carregando dados…" }: { label?: string }) {
  return <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{label}</div>;
}

export function ErrorBlock({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div><p className="font-medium">Não foi possível carregar os dados.</p><p className="text-xs opacity-80">{error.message}</p></div>
    </div>
  );
}

export function EmergencyBanner({ items, title = "Sinais que exigem atenção imediata" }: { items: string[]; title?: string }) {
  if (!items.length) return null;
  return (
    <div role="alert" className="flex gap-3 rounded-lg border-2 border-emergency bg-emergency/10 p-4">
      <Siren className="mt-0.5 size-5 shrink-0 text-emergency" />
      <div className="text-sm">
        <p className="font-semibold text-emergency">{title}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">{items.map((i) => <li key={i}>{i}</li>)}</ul>
        <p className="mt-2 text-xs text-muted-foreground">Em caso de dor no peito, falta de ar, desmaio, confusão, convulsão ou déficit neurológico, procure atendimento de emergência (SAMU 192). Esta ferramenta não substitui avaliação clínica.</p>
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs font-medium text-foreground/80">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Lista de textos editada como valores separados por vírgula/ponto e vírgula. */
export function ListInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join("; "));
  return (
    <Input
      value={text}
      placeholder={placeholder ?? "Separe por ponto e vírgula"}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(/[;\n]/).map((x) => x.trim()).filter(Boolean))}
    />
  );
}

export function ConfirmButton({ children, title, description, onConfirm, variant = "outline", size = "sm", confirmLabel = "Excluir" }: {
  children: ReactNode; title: string; description?: string; onConfirm: () => void | Promise<void>;
  variant?: "outline" | "destructive" | "ghost"; size?: "sm" | "default" | "icon"; confirmLabel?: string;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant={variant} size={size}>{children}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => void onConfirm()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Slider visual 0–100 para um efeito. O valor é intensidade relativa documentada, não benefício nem probabilidade. */
export function EffectSlider({ name, category, value, onChange, meta, readOnly, onRemove }: {
  name: string; category?: string; value: number; onChange?: (v: number) => void; meta?: ReactNode; readOnly?: boolean; onRemove?: () => void;
}) {
  return (
    <div className="group rounded-md border border-border bg-card p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          {category && <p className="eyebrow">{category}</p>}
        </div>
        <div className="flex items-baseline gap-2 text-right">
          <span className="font-data text-xl font-medium tabular-nums">{value}</span>
          <span className="text-[11px] text-muted-foreground">{intensityLabel(value)}</span>
        </div>
      </div>
      <div className="effect-track rounded-full py-1">
        <Slider value={[value]} min={0} max={100} step={1} disabled={readOnly} onValueChange={(v) => onChange?.(v[0] ?? 0)} aria-label={`Intensidade de ${name}`} />
      </div>
      {(meta || onRemove) && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">{meta}</div>
          {onRemove && <button type="button" onClick={onRemove} className="text-destructive opacity-70 hover:opacity-100">remover</button>}
        </div>
      )}
    </div>
  );
}

export function KeyValue({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-col border-b border-dashed border-border/70 pb-1.5">
          <dt className="eyebrow">{k}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap">{v === "" || v === null || v === undefined ? <span className="text-muted-foreground">Não informado</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Disclaimer({ children }: { children?: ReactNode }) {
  return (
    <p className="rounded-md border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
      {children ?? "Ferramenta de documentação, pesquisa e apoio informativo. Não é prescrição, não recomenda doses e não substitui avaliação profissional."}
    </p>
  );
}
