import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ForaDoAr } from "@/components/sistema/fora-do-ar";
import { getSupabase } from "@/lib/supabase";
import { getAcesso, isDemoMode, setDemoMode } from "@/lib/api";
import { definirEscopoCache, limparCache } from "@/lib/cache-local";
import { desligarAparelho } from "@/lib/aparelho";
import { mensagemLogin, servicoIndisponivel, temSessaoGuardada } from "@/lib/disponibilidade";
import type { AppUser } from "@/lib/types";

/** unavailable: há uma sessão válida ou guardada, mas o banco não responde (cota estourada, queda ou sem rede). */
type Status = "loading" | "signedOut" | "signedIn" | "unavailable";

interface AuthValue {
  status: Status;
  user: AppUser | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// Link do e-mail de convite/redefinição traz "#...&type=invite|recovery". Guardado aqui porque o cliente Supabase limpa o hash.
const TIPO_LINK = typeof window !== "undefined" ? new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type") : null;
const VEIO_DE_CONVITE = TIPO_LINK === "invite" || TIPO_LINK === "recovery";
/** Sem resposta depois disso e com sessão guardada, mostra o aviso em vez de "Carregando…" para sempre. */
const LIMITE_CARREGANDO_MS = 12_000;
/** Muda quando troca a pessoa, o papel ou as fazendas. */
const chaveAcesso = (u: AppUser | null) => (u ? `${u.id}|${u.role}|${u.fazendas?.join(",") ?? "todas"}` : "");

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<AppUser | null>(null);
  const [tentando, setTentando] = useState(false);
  const atual = useRef<AppUser | null>(null);
  const qc = useQueryClient();

  const definir = useCallback((u: AppUser | null, s: Status) => {
    // o que ficou na memória é de outro acesso: não pode aparecer para quem entra agora no mesmo navegador
    if (atual.current && chaveAcesso(atual.current) !== chaveAcesso(u)) qc.clear();
    definirEscopoCache(u?.fazendas ?? null);
    atual.current = u;
    setUser(u);
    setStatus(s);
  }, [qc]);

  /** Confere a sessão e o papel no banco. Se o banco não responder, quem já está usando continua e quem está entrando vê o aviso. */
  const conferir = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const semResposta = () => { if (!atual.current) definir(null, "unavailable"); };
    try {
      const { data, error } = await sb.auth.getSession(); // renova o acesso quando venceu
      const u = data.session?.user;
      if (!u) {
        if (error && servicoIndisponivel(error)) semResposta();
        else definir(null, "signedOut");
        return;
      }
      const acesso = await getAcesso();
      if (!acesso) {
        // E-mail sem papel cadastrado no VAR: não entra.
        void sb.auth.signOut();
        definir(null, "signedOut");
        return;
      }
      definir({ id: u.id, email: u.email ?? "", role: acesso.papel, fazendas: acesso.fazendas, demo: false }, "signedIn");
      if (VEIO_DE_CONVITE && window.location.pathname !== "/definir-senha") window.location.replace("/definir-senha");
    } catch {
      semResposta();
    }
  }, [definir]);

  useEffect(() => {
    if (isDemoMode()) setDemoMode(false); // o modo demonstração saiu do VAR: solta quem ficou nele neste navegador
    const sb = getSupabase();
    if (!sb) {
      setStatus("signedOut");
      return;
    }
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (!session?.user) {
        // Partida sem sessão, mas com uma guardada neste navegador: o acesso não pôde ser renovado porque o banco não respondeu.
        if (event === "INITIAL_SESSION" && temSessaoGuardada()) definir(null, "unavailable");
        else definir(null, "signedOut");
        return;
      }
      // Defer DB call out of the auth callback.
      setTimeout(() => void conferir(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [conferir, definir]);

  useEffect(() => {
    if (status !== "loading") return;
    const t = setTimeout(() => { if (temSessaoGuardada()) setStatus((s) => (s === "loading" ? "unavailable" : s)); }, LIMITE_CARREGANDO_MS);
    return () => clearTimeout(t);
  }, [status]);

  const tentarDeNovo = useCallback(async () => {
    setTentando(true);
    try { await conferir(); } finally { setTentando(false); }
  }, [conferir]);

  const signIn = useCallback(async (email: string, password: string) => {
    const sb = getSupabase();
    if (!sb) return "Banco de dados não conectado.";
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return mensagemLogin(error);
  }, []);

  const signOut = useCallback(async () => {
    // quem sai para de receber os avisos neste aparelho: outra pessoa pode entrar nele
    await Promise.race([desligarAparelho().catch(() => undefined), new Promise((r) => setTimeout(r, 4000))]);
    await getSupabase()?.auth.signOut();
    void limparCache();
    definir(null, "signedOut");
  }, [definir]);

  const value = useMemo(() => ({ status, user, signIn, signOut }), [status, user, signIn, signOut]);
  return (
    <AuthContext.Provider value={value}>
      {status === "unavailable" ? <ForaDoAr tentando={tentando} onTentar={() => void tentarDeNovo()} /> : children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
