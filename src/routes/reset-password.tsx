import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/kit";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nova senha — Norte Clinical Sync" },
      { name: "description", content: "Defina uma nova senha para sua conta." },
      { property: "og:title", content: "Nova senha — Norte Clinical Sync" },
      { property: "og:description", content: "Defina uma nova senha para sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (window.location.hash.includes("type=recovery")) setReady(true);
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  const save = async () => {
    if (password.length < 8) { toast.error("Use pelo menos 8 caracteres."); return; }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) { toast.error(error.message); return; }
    toast.success("Senha atualizada.");
    navigate({ to: "/painel" });
  };
  return (
    <div className="paper-grid flex min-h-screen items-center justify-center px-4">
      <div className="card-lab w-full max-w-sm space-y-4 p-6">
        <h1 className="text-2xl font-semibold">Nova senha</h1>
        {!ready && <p className="text-sm text-muted-foreground">Abra esta página pelo link recebido por e-mail.</p>}
        <Field label="Nova senha"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button className="w-full" disabled={!ready} onClick={save}>Salvar senha</Button>
      </div>
    </div>
  );
}
