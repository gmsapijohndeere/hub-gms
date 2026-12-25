import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { MockNotice } from "@/components/layout/mock-notice";
import { TalhoesTab } from "@/components/cadastros/talhoes-tab";
import { CulturasTab } from "@/components/cadastros/culturas-tab";
import { NovoTalhao } from "@/components/cadastros/novo-talhao";
import { ProdutosTab } from "@/components/cadastros/produtos-tab";
import { VariedadesTab } from "@/components/cadastros/variedades-tab";
import { DieselTab } from "@/components/cadastros/diesel-tab";
import { MaquinasTab } from "@/components/cadastros/maquinas-tab";
import { ParceirosTab } from "@/components/cadastros/parceiros-tab";
import { ClassesTab } from "@/components/cadastros/classes-tab";
import { OperadoresTab } from "@/components/cadastros/operadores-tab";
import { TurnosTab } from "@/components/cadastros/turnos-tab";
import { PendenciasTab } from "@/components/cadastros/pendencias-tab";
import { usePendencias } from "@/lib/pendencias";
import { culturasQuery, fazendasQuery, produtosQuery, talhoesQuery, variedadesQuery } from "@/lib/queries";

interface Search { tab?: string; fazenda?: string; q?: string; grupo?: "terceiros" }

export const Route = createFileRoute("/_app/cadastros")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["tab"] === "string") out.tab = s["tab"];
    if (typeof s["fazenda"] === "string") out.fazenda = s["fazenda"];
    if (typeof s["q"] === "string") out.q = s["q"];
    if (s["grupo"] === "terceiros") out.grupo = "terceiros";
    return out;
  },
  head: () => ({
    meta: [
      { title: "Cadastros — HUB GMS" },
      { name: "description", content: "Talhões, culturas, variedades e produtos." },
      { property: "og:title", content: "Cadastros — HUB GMS" },
      { property: "og:description", content: "Talhões, culturas, variedades e produtos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context: { queryClient: qc } }) =>
    Promise.all([
      qc.ensureQueryData(talhoesQuery),
      qc.ensureQueryData(fazendasQuery),
      qc.ensureQueryData(culturasQuery),
      qc.ensureQueryData(variedadesQuery),
      qc.ensureQueryData(produtosQuery),
    ]),
  component: CadastrosPage,
});

function CadastrosPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const npend = (usePendencias().data ?? []).length;
  const abas = useRef<HTMLDivElement>(null);
  // no celular a lista de abas rola: traz a aba aberta para a tela
  useEffect(() => { abas.current?.querySelector('[data-state="active"]')?.scrollIntoView({ inline: "center", block: "nearest" }); }, [search.tab]);
  const set = (next: Search) => void navigate({ search: (prev: Search) => ({ ...prev, ...next }), replace: true });

  return (
    <div>
      <PageHeader title="Cadastros" description="Base de dados das fazendas GMS" />
      <MockNotice />
      <Tabs value={search.tab ?? "talhoes"} onValueChange={(tab) => set({ tab })}>
        <TabsList ref={abas} className="mb-4 h-auto w-full justify-start overflow-x-auto">
          <TabsTrigger value="pendencias">Pendências{npend > 0 && <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: "#E1B75A", color: "#251C10" }}>{npend}</span>}</TabsTrigger>
          <TabsTrigger value="maquinas">Máquinas</TabsTrigger>
          <TabsTrigger value="parceiros">Parceiros</TabsTrigger>
          <TabsTrigger value="talhoes">Talhões</TabsTrigger>
          <TabsTrigger value="culturas">Culturas</TabsTrigger>
          <TabsTrigger value="variedades">Variedades</TabsTrigger>
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="tipos">Tipos de máquina</TabsTrigger>
          <TabsTrigger value="operadores">Operadores</TabsTrigger>
          <TabsTrigger value="turnos">Turnos</TabsTrigger>
          <TabsTrigger value="diesel">Diesel</TabsTrigger>
        </TabsList>
        <TabsContent value="pendencias">
          <PendenciasTab />
        </TabsContent>
        <TabsContent value="talhoes">
          <NovoTalhao />
          <TalhoesTab fazenda={search.fazenda ?? ""} q={search.q ?? ""} onChange={set} />
        </TabsContent>
        <TabsContent value="culturas">
          <CulturasTab />
        </TabsContent>
        <TabsContent value="variedades">
          <VariedadesTab />
        </TabsContent>
        <TabsContent value="produtos">
          <ProdutosTab />
        </TabsContent>
        <TabsContent value="maquinas">
          <MaquinasTab grupo={search.grupo ?? "gms"} onGrupo={(g) => void navigate({ search: (prev: Search) => { const { grupo: _g, ...resto } = prev; return g === "terceiros" ? { ...resto, tab: "maquinas", grupo: g } : { ...resto, tab: "maquinas" }; }, replace: true })} />
        </TabsContent>
        <TabsContent value="parceiros">
          <ParceirosTab />
        </TabsContent>
        <TabsContent value="tipos">
          <ClassesTab />
        </TabsContent>
        <TabsContent value="operadores">
          <OperadoresTab />
        </TabsContent>
        <TabsContent value="turnos">
          <TurnosTab />
        </TabsContent>
        <TabsContent value="diesel">
          <DieselTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
