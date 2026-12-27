import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { useAuth } from "@/hooks/use-auth";
import { FiltrosProvider } from "@/lib/filtros";
import { AlertaPendencias } from "@/components/alerta-pendencias";
import { FaixaAlertasGraves } from "@/components/alertas/painel-graves";
import { FaixaAvisos } from "@/components/sistema/faixa-avisos";
import { OuvinteNotificacoes } from "@/components/notificacoes/sino";
import { Simbolo } from "@/components/layout/brand";
import { useSincronia } from "@/lib/pulso";

// Session lives in browser storage, so the protected area renders client-side only.
export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppLayout,
});

/** Pergunta ao banco o que mudou e atualiza só o que precisa, em todas as telas. */
function Sincronia() { useSincronia(); return null; }

/** Telas da equipe: quem entra só com as fazendas dele não usa. */
const DA_EQUIPE = ["/conectividade", "/terceiros", "/seletiva", "/planejamento", "/cadastros", "/usuarios", "/sistema"];

function AppLayout() {
  const { status, user } = useAuth();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  useEffect(() => {
    if (status === "signedOut") void navigate({ to: "/login" });
  }, [status, navigate]);

  if (status !== "signedIn") {
    return <div className="grid min-h-screen place-items-center content-center gap-4 text-sm text-muted-foreground"><Simbolo className="h-20 animate-pulse" />Carregando…</div>;
  }
  return (
    <FiltrosProvider>
      <Sincronia />
      <OuvinteNotificacoes />
      <SidebarProvider>
        <div className="flex min-h-screen w-full">
          <AppSidebar />
          <SidebarInset className="min-w-0 bg-background">
            <AppHeader />
            <FaixaAvisos />
            <FaixaAlertasGraves />
            <AlertaPendencias />
            <main className="flex-1 p-4 md:p-6">
              {user?.fazendas && DA_EQUIPE.some((x) => path.startsWith(x)) ? <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Esta tela é da equipe de agricultura digital.</p> : <Outlet />}
            </main>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </FiltrosProvider>
  );
}
