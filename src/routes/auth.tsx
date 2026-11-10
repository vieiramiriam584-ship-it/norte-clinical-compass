import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import { Compass, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import "@lovable.dev/cloud-auth-js/styles.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/kit";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const search = z.object({ next: z.string().optional() });
const safeNext = (n?: string) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/painel");

export const Route = createFileRoute("/auth")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Entrar — Norte Clinical Sync" },
      { name: "description", content: "Acesse seu espaço privado de documentação farmacológica e clínica." },
      { property: "og:title", content: "Entrar — Norte Clinical Sync" },
      { property: "og:description", content: "Acesse seu espaço privado de documentação farmacológica e clínica." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
  );
}

function AuthPage() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const target = safeNext(next);

  const signIn = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) { toast.error(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : error.message); return; }
    navigate({ to: target });
  };
  const signUp = async () => {
    if (password.length < 8) { toast.error("Use uma senha com pelo menos 8 caracteres."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + target } });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setSent(true);
  };
  const reset = async () => {
    if (!email) { toast.error("Informe o e-mail para receber o link."); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    if (error) { toast.error(error.message); return; }
    toast.success("Se o e-mail existir, você receberá um link para criar nova senha.");
  };
  const oauth = async (provider: "google" | "lovable") => {
    sessionStorage.setItem("norte:next", target);
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) { toast.error("Não foi possível entrar com este provedor."); return; }
    if (result.redirected) return;
    navigate({ to: target });
  };

  return (
    <div className="paper-grid flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card-lab w-full max-w-md p-6 md:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground"><Compass className="size-5" /></span>
          <div>
            <h1 className="text-2xl font-semibold">Norte Clinical Sync</h1>
            <p className="text-xs text-muted-foreground">Seus dados ficam privados e isolados na sua conta.</p>
          </div>
        </div>
        {sent ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">Confirme seu e-mail</p>
            <p className="text-muted-foreground">Enviamos um link para <strong>{email}</strong>. Depois de confirmar, volte aqui e entre.</p>
            <Button variant="outline" className="mt-2" onClick={() => setSent(false)}>Voltar</Button>
          </div>
        ) : (
          <Tabs defaultValue="entrar">
            <TabsList className="mb-4 grid w-full grid-cols-2">
              <TabsTrigger value="entrar">Entrar</TabsTrigger>
              <TabsTrigger value="criar">Criar conta</TabsTrigger>
            </TabsList>
            <div className="space-y-2">
              <button type="button" onClick={() => oauth("google")} className="flex h-10 w-full items-center justify-center gap-2.5 rounded-md border border-[#747775] bg-[#FFFFFF] px-3 text-sm font-medium text-[#1F1F1F]">
                <GoogleLogo /> Continuar com Google
              </button>
              <button type="button" className="lovable-auth-button w-full" onClick={() => oauth("lovable")}>Continue with Lovable</button>
            </div>
            <div className="my-4 flex items-center gap-3 text-[11px] text-muted-foreground"><span className="h-px flex-1 bg-border" />ou com e-mail<span className="h-px flex-1 bg-border" /></div>
            <div className="space-y-3">
              <Field label="E-mail"><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="Senha"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            </div>
            <TabsContent value="entrar" className="mt-4 space-y-2">
              <Button className="w-full" disabled={busy || !email || !password} onClick={signIn}>{busy && <Loader2 className="animate-spin" />}Entrar</Button>
              <button type="button" onClick={reset} className="w-full text-center text-xs text-primary hover:underline">Esqueci minha senha</button>
            </TabsContent>
            <TabsContent value="criar" className="mt-4 space-y-2">
              <Button className="w-full" disabled={busy || !email || !password} onClick={signUp}>{busy && <Loader2 className="animate-spin" />}Criar conta</Button>
              <p className="text-[11px] text-muted-foreground">Se você usava a versão anterior, crie a conta com o mesmo e-mail: seus registros exportados poderão ser importados para esta conta em “Dados e configurações”.</p>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
