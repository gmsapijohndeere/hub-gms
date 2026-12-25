import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ForaDoAr } from "@/components/sistema/fora-do-ar";
import { getSupabase } from "@/lib/supabase";
import { getUserRole, isDemoMode, setDemoMode } from "@/lib/api";
import { mensagemLogin, servicoIndisponivel, temSessaoGuardada } from "@/lib/disponibilidade";
import type { AppUser } from "@/lib/types";

/** unavailable: há uma sessão válida ou guardada, mas o banco não responde (cota estourada, queda ou sem rede). */
type Status = "loading" | "signedOut" | "signedIn" | "unavailable";

interface AuthValue {
  status: Status;
  user: AppUser | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signInDemo: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// Link do e-mail de convite/redefinição traz "#...&type=invite|recovery". Guardado aqui porque o cliente Supabase limpa o hash.
const TIPO_LINK = typeof window !== "undefined" ? new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type") : null;
const VEIO_DE_CONVITE = TIPO_LINK === "invite" || TIPO_LINK === "recovery";
const DEMO_USER: AppUser = { id: "demo", email: "demo@gmsagro.com.br", role: "admin", demo: true };
/** Sem resposta depois disso e com sessão guardada, mostra o aviso em vez de "Carregando…" para sempre. */
const LIMITE_CARREGANDO_MS = 12_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<AppUser | null>(null);
  const [tentando, setTentando] = useState(false);
  const atual = useRef<AppUser | null>(null);

  const definir = useCallback((u: AppUser | null, s: Status) => {
    atual.current = u;
    setUser(u);
    setStatus(s);
  }, []);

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
      const role = await getUserRole(u.id);
      if (!role) {
        // E-mail sem papel cadastrado no HUB: não entra.
        void sb.auth.signOut();
        definir(null, "signedOut");
        return;
      }
      definir({ id: u.id, email: u.email ?? "", role, demo: false }, "signedIn");
      if (VEIO_DE_CONVITE && window.location.pathname !== "/definir-senha") window.location.replace("/definir-senha");
    } catch {
      semResposta();
    }
  }, [definir]);

  useEffect(() => {
    if (isDemoMode()) {
      definir(DEMO_USER, "signedIn");
      return;
    }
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
    if (!sb) return "Banco de dados não conectado. Use o modo demonstração.";
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return mensagemLogin(error);
  }, []);

  const signInDemo = useCallback(() => {
    setDemoMode(true);
    definir(DEMO_USER, "signedIn");
  }, [definir]);

  const signOut = useCallback(async () => {
    if (isDemoMode()) setDemoMode(false);
    else await getSupabase()?.auth.signOut();
    definir(null, "signedOut");
  }, [definir]);

  const value = useMemo(() => ({ status, user, signIn, signInDemo, signOut }), [status, user, signIn, signInDemo, signOut]);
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
