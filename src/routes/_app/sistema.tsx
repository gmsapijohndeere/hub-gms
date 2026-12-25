import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/layout/page-header";
import { Limites } from "@/components/sistema/limites";
import { ConexoesParceiros, DadosJohnDeere, HistoricoAvisos } from "@/components/sistema/paineis";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_app/sistema")({
  head: () => ({ meta: [{ title: "Sistema — HUB GMS" }, { name: "description", content: "Limites do banco, dados da John Deere e parceiros." }] }),
  component: Sistema,
});

function Sistema() {
  const { user } = useAuth();
  const cabecalho = <PageHeader grupo="Configurar" title="Sistema" description="Limites do banco, dados da John Deere e parceiros" />;
  if (user?.role !== "admin" && user?.role !== "editor") return <>{cabecalho}<p className="text-sm text-muted-foreground">Esta página é para administradores e editores.</p></>;
  return (
    <div className="space-y-5">
      {cabecalho}
      <Limites />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr] xl:items-start">
        <DadosJohnDeere />
        <div className="space-y-5"><ConexoesParceiros /><HistoricoAvisos /></div>
      </div>
    </div>
  );
}
