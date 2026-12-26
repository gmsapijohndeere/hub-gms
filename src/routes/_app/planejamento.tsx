import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { MockNotice } from "@/components/layout/mock-notice";
import { AbasNav } from "@/components/gms/kit";
import { NovoPlanejamento } from "@/components/planejamento/novo-planejamento";
import { PlanejamentosLista } from "@/components/planejamento/planejamentos-lista";
import { useAuth } from "@/hooks/use-auth";
import { useFiltros } from "@/lib/filtros";
import { culturasQuery, fazendasQuery, produtosQuery, safrasQuery, talhoesQuery, variedadesQuery } from "@/lib/queries";

type Aba = "novo" | "criados";

export const Route = createFileRoute("/_app/planejamento")({
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } => (s["aba"] === "criados" ? { aba: "criados" } : {}),
  head: () => ({
    meta: [
      { title: "Planejamento — VAR GMS" },
      { name: "description", content: "Planeje plantio, colheita e aplicação por fazenda e talhão." },
      { property: "og:title", content: "Planejamento — VAR GMS" },
      { property: "og:description", content: "Planeje plantio, colheita e aplicação por fazenda e talhão." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context: { queryClient: qc } }) =>
    Promise.all([
      qc.ensureQueryData(safrasQuery),
      qc.ensureQueryData(fazendasQuery),
      qc.ensureQueryData(culturasQuery),
      qc.ensureQueryData(talhoesQuery),
      qc.ensureQueryData(variedadesQuery),
      qc.ensureQueryData(produtosQuery),
    ]),
  component: PlanejamentoPage,
});

function PlanejamentoPage() {
  const { data: safras } = useSuspenseQuery(safrasQuery);
  const { data: fazendas } = useSuspenseQuery(fazendasQuery);
  const { data: culturas } = useSuspenseQuery(culturasQuery);
  const { data: talhoes } = useSuspenseQuery(talhoesQuery);
  const { data: variedades } = useSuspenseQuery(variedadesQuery);
  const { data: produtos } = useSuspenseQuery(produtosQuery);
  const { aba = "novo" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = useAuth();
  const { safra } = useFiltros();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const safraId = safras.find((s) => s.id === safra || s.nome === safra)?.id ?? safras[0]?.id ?? safra;

  return (
    <div className="max-w-5xl">
      <PageHeader grupo="Planejar" title="Planejamento" description="Defina o que será feito, onde e quando. O Andamento acompanha sozinho com os dados das máquinas." />
      <MockNotice />
      <div className="mb-4">
        <AbasNav<Aba> abas={[{ id: "novo", titulo: "Novo planejamento" }, { id: "criados", titulo: "Planejados" }]} valor={aba}
          onChange={(v) => void navigate({ search: v === "novo" ? {} : { aba: v }, replace: true })} />
      </div>
      {aba === "novo" ? (
        <NovoPlanejamento safra={safraId} fazendas={fazendas} culturas={culturas} talhoes={talhoes} variedades={variedades} produtos={produtos} podeEditar={podeEditar} />
      ) : (
        <PlanejamentosLista safras={safras} variedades={variedades} produtos={produtos} podeEditar={podeEditar} />
      )}
    </div>
  );
}
