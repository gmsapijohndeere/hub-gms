import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/layout/brand";
import { useAuth } from "@/hooks/use-auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Entrar — HUB GMS" },
      { name: "description", content: "Acesso ao HUB GMS da GMS Agronegócios." },
      { property: "og:title", content: "Entrar — HUB GMS" },
      { property: "og:description", content: "Acesso ao HUB GMS da GMS Agronegócios." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { status, signIn, signInDemo } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "signedIn") void navigate({ to: "/planejamento" });
  }, [status, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await signIn(email, password));
    setBusy(false);
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 shadow-brand">
        <BrandMark className="mb-6" />
        <h1 className="mb-1 text-xl font-bold text-secondary">Entrar</h1>
        <p className="mb-6 text-sm text-muted-foreground">Use seu e-mail corporativo.</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Senha</Label>
            <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy || !isSupabaseConfigured}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>
        </form>
        <div className="mt-6 border-t pt-4">
          {!isSupabaseConfigured && (
            <p className="mb-3 text-xs text-muted-foreground">Banco de dados ainda não conectado.</p>
          )}
          <Button variant="secondary" className="w-full" onClick={signInDemo}>
            Entrar em modo demonstração
          </Button>
        </div>
      </div>
    </div>
  );
}
