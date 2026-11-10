import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Compass, HeartPulse, LineChart, Network, FlaskConical } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Norte Clinical Sync — documentação farmacológica longitudinal" },
      { name: "description", content: "Base farmacológica editável, diário de exposições, curvas PK/PD, interações contextuais e sinais vitais em uma linha do tempo única." },
      { property: "og:title", content: "Norte Clinical Sync" },
      { property: "og:description", content: "Base farmacológica, curvas PK/PD, interações contextuais e sinais vitais em uma linha do tempo única." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return;
      const stored = sessionStorage.getItem("norte:next");
      sessionStorage.removeItem("norte:next");
      navigate({ to: stored && stored.startsWith("/") && !stored.startsWith("//") ? stored : "/painel" });
    });
  }, [navigate]);
  const features = [
    { icon: FlaskConical, t: "Base farmacológica", d: "PK, PD, alvos, formulações e efeitos 0–100 com fonte rastreável." },
    { icon: LineChart, t: "Curvas PK/PD", d: "Exposição relativa e fases de efeito a partir dos seus registros." },
    { icon: Network, t: "Interações contextuais", d: "Pares e combinações, tempo, dose e achados — sem inventar evidência." },
    { icon: HeartPulse, t: "Sinais vitais", d: "PA, FC, SpO₂ e medições ortostáticas na mesma linha do tempo." },
  ];
  return (
    <div className="paper-grid min-h-screen">
      <div className="mx-auto flex max-w-5xl flex-col px-6 py-10 md:py-16">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground"><Compass className="size-5" /></span>
          <span className="font-serif text-xl font-semibold">Norte Clinical Sync</span>
        </div>
        <h1 className="mt-14 max-w-3xl text-4xl font-semibold leading-[1.05] md:text-6xl">Entenda como o que você toma afeta você — e leve um histórico preciso ao cuidado.</h1>
        <p className="mt-5 max-w-2xl text-muted-foreground">Uma ferramenta de documentação, pesquisa e apoio informativo. Não prescreve, não sugere doses e sempre mostra a fonte, a evidência e os limites de cada análise.</p>
        <div className="mt-8 flex gap-3">
          <Button asChild size="lg"><Link to="/auth" search={{}}>Entrar ou criar conta</Link></Button>
        </div>
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, t, d }) => (
            <div key={t} className="card-lab p-4">
              <Icon className="size-5 text-primary" />
              <p className="mt-3 font-medium">{t}</p>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
