import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { MockNotice } from "@/components/layout/mock-notice";
import { TalhoesTab } from "@/components/cadastros/talhoes-tab";
import { MaquinasTab } from "@/components/cadastros/maquinas-tab";
import { SimpleListTab } from "@/components/cadastros/simple-list-tab";
import { culturasQuery, fazendasQuery, produtosQuery, talhoesQuery, variedadesQuery } from "@/lib/queries";

interface Search { tab?: string; fazenda?: string; q?: string }

export const Route = createFileRoute("/_app/cadastros")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["tab"] === "string") out.tab = s["tab"];
    if (typeof s["fazenda"] === "string") out.fazenda = s["fazenda"];
    if (typeof s["q"] === "string") out.q = s["q"];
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
  const { data: culturas } = useSuspenseQuery(culturasQuery);
  const { data: variedades } = useSuspenseQuery(variedadesQuery);
  const { data: produtos } = useSuspenseQuery(produtosQuery);
  const culturaNome = new Map(culturas.map((c) => [c.id, c.nome]));
  const set = (next: Search) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true });

  return (
    <div>
      <PageHeader title="Cadastros" description="Base de dados das fazendas GMS" />
      <MockNotice />
      <Tabs value={search.tab ?? "talhoes"} onValueChange={(tab) => set({ tab })}>
        <TabsList className="mb-4">
          <TabsTrigger value="talhoes">Talhões</TabsTrigger>
          <TabsTrigger value="culturas">Culturas</TabsTrigger>
          <TabsTrigger value="variedades">Variedades</TabsTrigger>
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="maquinas">Máquinas</TabsTrigger>
        </TabsList>
        <TabsContent value="talhoes">
          <TalhoesTab fazenda={search.fazenda ?? ""} q={search.q ?? ""} onChange={set} />
        </TabsContent>
        <TabsContent value="culturas">
          <SimpleListTab columns={["Cultura"]} rows={culturas.map((c) => ({ id: c.id, cells: [c.nome] }))} />
        </TabsContent>
        <TabsContent value="variedades">
          <SimpleListTab
            columns={["Variedade", "Cultura"]}
            rows={variedades.map((v) => ({ id: v.id, cells: [v.nome, culturaNome.get(v.culturaId) ?? "—"] }))}
          />
        </TabsContent>
        <TabsContent value="produtos">
          <SimpleListTab columns={["Produto", "Unidade"]} rows={produtos.map((p) => ({ id: p.id, cells: [p.nome, p.unidade] }))} />
        </TabsContent>
        <TabsContent value="maquinas">
          <MaquinasTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
