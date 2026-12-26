import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TelaEntrada } from "@/components/layout/tela-entrada";
import { useAuth } from "@/hooks/use-auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Entrar — VAR GMS" },
      { name: "description", content: "Acesso ao VAR, a Verificação Agrícola Remota da GMS." },
      { property: "og:title", content: "Entrar — VAR GMS" },
      { property: "og:description", content: "Acesso ao VAR, a Verificação Agrícola Remota da GMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { status, signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "signedIn") void navigate({ to: "/visao-geral" });
  }, [status, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await signIn(email, password));
    setBusy(false);
  }

  return (
    <TelaEntrada>
        <h1 className="mb-1 text-xl font-bold text-secondary">Entrar</h1>
        <p className="mb-6 text-sm text-muted-foreground">Use seu e-mail corporativo.</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" autoComplete="username" className="h-11" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Senha</Label>
            <Input id="password" type="password" autoComplete="current-password" className="h-11" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-11 w-full" disabled={busy || !isSupabaseConfigured}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>
        </form>
        {!isSupabaseConfigured && <p className="mt-4 text-xs text-muted-foreground">Banco de dados ainda não conectado.</p>}
    </TelaEntrada>
  );
}
