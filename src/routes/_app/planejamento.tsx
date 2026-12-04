import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/page-header";
import { MockNotice } from "@/components/layout/mock-notice";
import { Field, SelectField } from "@/components/planejamento/field";
import { TalhaoPicker } from "@/components/planejamento/talhao-picker";
import { savePlanejamento } from "@/lib/api";
import { validatePlanejamento } from "@/lib/planejamento";
import { culturasQuery, fazendasQuery, produtosQuery, safrasQuery, talhoesQuery, variedadesQuery } from "@/lib/queries";
import type { Operacao, PlanejamentoInput } from "@/lib/types";

export const Route = createFileRoute("/_app/planejamento")({
  head: () => ({
    meta: [
      { title: "Planejamento — HUB GMS" },
      { name: "description", content: "Planejamento de plantio e aplicação por talhão." },
      { property: "og:title", content: "Planejamento — HUB GMS" },
      { property: "og:description", content: "Planejamento de plantio e aplicação por talhão." },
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

const empty = { safraId: "", fazendaId: "", operacao: "" as Operacao | "", culturaId: "" };

function PlanejamentoPage() {
  const { data: safras } = useSuspenseQuery(safrasQuery);
  const { data: fazendas } = useSuspenseQuery(fazendasQuery);
  const { data: culturas } = useSuspenseQuery(culturasQuery);
  const { data: talhoes } = useSuspenseQuery(talhoesQuery);
  const { data: variedades } = useSuspenseQuery(variedadesQuery);
  const { data: produtos } = useSuspenseQuery(produtosQuery);

  const [f, setF] = useState(empty);
  const [talhaoIds, setTalhaoIds] = useState<string[]>([]);
  const [insumoId, setInsumoId] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");

  // Changing a filter resets everything below it in the cascade.
  const pick = (key: keyof typeof empty, value: string) => {
    const order: (keyof typeof empty)[] = ["safraId", "fazendaId", "operacao", "culturaId"];
    const idx = order.indexOf(key);
    const next = { ...f, [key]: value };
    order.slice(idx + 1).forEach((k) => (next[k] = ""));
    setF(next);
    if (key === "safraId" || key === "fazendaId") setTalhaoIds([]);
    setInsumoId("");
  };

  const ready = Boolean(f.safraId && f.fazendaId && f.operacao && f.culturaId);
  const plantio = f.operacao === "plantio";
  const talhoesFazenda = talhoes.filter((t) => t.ativo && t.fazendaId === f.fazendaId);
  const insumos = plantio
    ? variedades.filter((v) => v.culturaId === f.culturaId).map((v) => ({ value: v.id, label: v.nome }))
    : produtos.map((p) => ({ value: p.id, label: `${p.nome} (${p.unidade})` }));

  const mutation = useMutation({
    mutationFn: savePlanejamento,
    onSuccess: () => toast.success("Planejamento salvo."),
    onError: () => toast.error("Não foi possível salvar o planejamento."),
  });

  function onSave() {
    if (!f.operacao) return;
    const input: PlanejamentoInput = {
      safraId: f.safraId, fazendaId: f.fazendaId, operacao: f.operacao, culturaId: f.culturaId,
      talhaoIds, insumoId, quantidade: Number(quantidade), dataInicio, dataFim,
    };
    const errors = validatePlanejamento(input);
    if (errors.length) {
      errors.forEach((e) => toast.error(e));
      return;
    }
    mutation.mutate(input);
  }

  return (
    <div className="max-w-5xl">
      <PageHeader title="Planejamento" description="Defina safra, fazenda, operação e cultura para planejar os talhões." />
      <MockNotice />
      <section className="mb-6 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField label="Safra" value={f.safraId} onChange={(v) => pick("safraId", v)}
          options={safras.map((s) => ({ value: s.id, label: s.nome }))} />
        <SelectField label="Fazenda" value={f.fazendaId} onChange={(v) => pick("fazendaId", v)} disabled={!f.safraId}
          options={fazendas.map((x) => ({ value: x.id, label: `${x.sigla} ${x.nome}` }))} />
        <SelectField label="Operação" value={f.operacao} onChange={(v) => pick("operacao", v)} disabled={!f.fazendaId}
          options={[{ value: "plantio", label: "Plantio" }, { value: "aplicacao", label: "Aplicação" }]} />
        <SelectField label="Cultura" value={f.culturaId} onChange={(v) => pick("culturaId", v)} disabled={!f.operacao}
          options={culturas.map((c) => ({ value: c.id, label: c.nome }))} />
      </section>

      {!ready ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          Preencha os filtros acima para selecionar os talhões.
        </p>
      ) : (
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 font-semibold text-secondary">Talhões</h2>
            <TalhaoPicker talhoes={talhoesFazenda} selected={talhaoIds} onChange={setTalhaoIds} />
          </section>
          <section className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField label={plantio ? "Variedade" : "Produto"} value={insumoId} onChange={setInsumoId} options={insumos} />
            <Field label={plantio ? "População (plantas/ha)" : "Dose (por ha)"} htmlFor="quantidade">
              <Input id="quantidade" type="number" min="0" step="any" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
            </Field>
            <Field label="Início da janela" htmlFor="inicio">
              <Input id="inicio" type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
            </Field>
            <Field label="Fim da janela" htmlFor="fim">
              <Input id="fim" type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
            </Field>
          </section>
          <div className="flex justify-end">
            <Button size="lg" onClick={onSave} disabled={mutation.isPending}>
              {mutation.isPending ? "Salvando…" : "Salvar planejamento"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
