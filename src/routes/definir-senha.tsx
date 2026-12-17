import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/layout/brand";
import { useAuth } from "@/hooks/use-auth";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/definir-senha")({
  head: () => ({ meta: [{ title: "Criar senha — HUB GMS" }, { name: "robots", content: "noindex" }] }),
  component: DefinirSenha,
});

function DefinirSenha() {
  const { status, user } = useAuth();
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feito, setFeito] = useState(false);
  const [semLink, setSemLink] = useState(false);
  // Link do Hub: ?token_hash=...&type=invite|recovery. O token só é gasto quando a pessoa toca em "Continuar".
  const [params] = useState(() => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search)));
  const tokenHash = params.get("token_hash");
  const tipoToken = params.get("type") === "invite" ? "invite" : "recovery";
  const [validando, setValidando] = useState(false);

  async function continuar() {
    const sb = getSupabase();
    if (!sb || !tokenHash) return;
    setValidando(true);
    setErro(null);
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipoToken });
    setValidando(false);
    if (error) { setSemLink(true); setErro("Este link expirou ou já foi usado."); }
  }

  // Sem sessão após alguns segundos = link expirado/já usado.
  useEffect(() => {
    if (status === "signedIn" || tokenHash) return; // com token_hash espera o toque em "Continuar"
    const t = setTimeout(() => setSemLink(true), 6000);
    return () => clearTimeout(t);
  }, [status, tokenHash]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (senha.length < 8) return setErro("Use pelo menos 8 caracteres.");
    if (senha !== conf) return setErro("As senhas não são iguais.");
    const sb = getSupabase();
    if (!sb) return setErro("Banco de dados não conectado.");
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: senha });
    setBusy(false);
    if (error) return setErro(/same|different/i.test(error.message) ? "Escolha uma senha diferente da anterior." : error.message);
    await sb.rpc("app_senha_definida"); // marca no Hub que a senha foi criada (ignora falha)
    setFeito(true);
    setTimeout(() => window.location.assign("/visao-geral"), 1200);
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-8 shadow-brand">
        <BrandMark className="mb-6" />
        <h1 className="mb-1 text-xl font-bold text-secondary">Criar sua senha</h1>
        {status !== "signedIn" && tokenHash && !semLink ? (
          <>
            <p className="mb-5 text-sm text-muted-foreground">Você foi convidado para o HUB GMS. Toque em continuar para criar sua senha.</p>
            <Button className="w-full" onClick={() => void continuar()} disabled={validando}>{validando ? "Validando…" : "Continuar"}</Button>
          </>
        ) : status !== "signedIn" ? (
          <p className="text-sm text-muted-foreground">
            {semLink ? "Este link expirou ou já foi usado. Peça um novo link ao administrador do Hub, ou entre com seu e-mail e senha." : "Validando o convite…"}
            {semLink && <a href="/login" className="mt-4 block font-semibold underline">Ir para o login</a>}
          </p>
        ) : feito ? (
          <p className="text-sm text-secondary">Senha criada. Entrando no Hub…</p>
        ) : (
          <>
            <p className="mb-5 text-sm text-muted-foreground">Olá{user?.email ? `, ${user.email}` : ""}. Escolha uma senha para acessar o HUB GMS.</p>
            <form onSubmit={enviar} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="senha">Nova senha</Label>
                <Input id="senha" type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} />
                <p className="text-xs text-muted-foreground">Mínimo de 8 caracteres.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="conf">Repita a senha</Label>
                <Input id="conf" type="password" autoComplete="new-password" required value={conf} onChange={(e) => setConf(e.target.value)} />
              </div>
              {erro && <p className="text-sm text-destructive">{erro}</p>}
              <Button type="submit" className="w-full" disabled={busy}>{busy ? "Salvando…" : "Salvar e entrar"}</Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
