import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase";
import { getUserRole, isDemoMode, setDemoMode } from "@/lib/api";
import type { AppUser } from "@/lib/types";

type Status = "loading" | "signedOut" | "signedIn";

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<AppUser | null>(null);

  useEffect(() => {
    if (isDemoMode()) {
      setUser(DEMO_USER);
      setStatus("signedIn");
      return;
    }
    const sb = getSupabase();
    if (!sb) {
      setStatus("signedOut");
      return;
    }
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      if (!u) {
        setUser(null);
        setStatus("signedOut");
        return;
      }
      // Defer DB call out of the auth callback.
      setTimeout(() => {
        void getUserRole(u.id).then((role) => {
          if (!role) {
            // E-mail sem papel cadastrado no HUB: não entra.
            void sb.auth.signOut();
            setUser(null);
            setStatus("signedOut");
            return;
          }
          setUser({ id: u.id, email: u.email ?? "", role, demo: false });
          setStatus("signedIn");
          if (VEIO_DE_CONVITE && window.location.pathname !== "/definir-senha") window.location.replace("/definir-senha");
        });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const sb = getSupabase();
    if (!sb) return "Banco de dados não conectado. Use o modo demonstração.";
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return error ? "E-mail ou senha inválidos." : null;
  }, []);

  const signInDemo = useCallback(() => {
    setDemoMode(true);
    setUser(DEMO_USER);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    if (isDemoMode()) setDemoMode(false);
    else await getSupabase()?.auth.signOut();
    setUser(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signInDemo, signOut }), [status, user, signIn, signInDemo, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
