import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { definirMaquinaFazenda, listMaquinas } from "@/lib/maquina";
import { listFazendas } from "@/lib/api";
import { QK_CLASSES, definirClasseMaquina, useClassesMaquina } from "@/lib/maquina-classe";

export function MaquinasTab() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [semFazenda, setSemFazenda] = useState(false);
  const [arquivadas, setArquivadas] = useState(false);

  const maq = useQuery({ queryKey: ["maquinas"], queryFn: listMaquinas });
  const faz = useQuery({ queryKey: ["fazendas-codigo"], queryFn: listFazendas });
  const salvar = useMutation({
    mutationFn: (v: { serial: string; fazenda: string }) => definirMaquinaFazenda(v.serial, v.fazenda),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maquinas"] });
      void qc.invalidateQueries({ queryKey: ["maquina-dia"] });
    },
  });

  const { classes, manual, faltaSql, tipoDe, tipoAutoDe } = useClassesMaquina();
  const salvarTipo = useMutation({
    mutationFn: (v: { serial: string; classe: string }) => definirClasseMaquina(v.serial, v.classe),
    onSuccess: () => void qc.invalidateQueries({ queryKey: QK_CLASSES }),
  });
  const lista = useMemo(() => (maq.data ?? []).map((m) => ({ ...m, tipoPt: tipoDe({ serial: m.serial, nome: m.nome, modelo: m.modelo }) })), [maq.data, tipoDe]);
  const tipos = useMemo(() => classes.filter((c) => lista.some((m) => m.tipoPt === c.nome)).map((c) => c.nome), [lista, classes]);
  const filtrada = lista
    .filter((m) => arquivadas || !m.arquivada)
    .filter((m) => !tipo || m.tipoPt === tipo)
    .filter((m) => !semFazenda || !m.fazenda)
    .filter((m) => !busca || (m.nome + m.serial + m.modelo).toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => a.tipoPt.localeCompare(b.tipoPt, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  const pendentes = lista.filter((m) => !m.arquivada && !m.fazenda).length;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A fazenda definida aqui é usada nos relatórios (Analisar Máquina e demais). Máquinas sem fazenda
        usam a fazenda do talhão trabalhado. Pendentes: <b>{pendentes}</b>
      </p>
      <div className="flex flex-wrap gap-3 text-sm">
        <input placeholder="Buscar nome, série ou modelo" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1" />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todos os tipos</option>
          {tipos.map((t) => <option key={t}>{t}</option>)}
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={semFazenda} onChange={(e) => setSemFazenda(e.target.checked)} /> Sem fazenda</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={arquivadas} onChange={(e) => setArquivadas(e.target.checked)} /> Mostrar arquivadas</label>
      </div>
      {maq.isLoading && <p>Carregando…</p>}
      {maq.error && <p className="text-red-600">Erro: {(maq.error as Error).message}</p>}
      {(salvar.error ?? salvarTipo.error) && <p className="text-red-600">Erro ao salvar: {((salvar.error ?? salvarTipo.error) as Error).message}</p>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}>
            <tr>{["Máquina", "Tipo", "Modelo", "Série", "Fazenda"].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {filtrada.map((m) => (
              <tr key={m.serial} className="border-t">
                <td className="px-2 py-1">{m.nome}{m.arquivada ? " (arquivada)" : ""}</td>
                <td className="px-2 py-1">
                  <select
                    value={manual[m.serial] ?? ""}
                    disabled={faltaSql || salvarTipo.isPending}
                    onChange={(e) => salvarTipo.mutate({ serial: m.serial, classe: e.target.value })}
                    className="max-w-[13rem] rounded border px-2 py-1"
                    title={manual[m.serial] ? "Tipo definido manualmente" : "Tipo automático, pelas regras de Tipos de máquina"}
                  >
                    <option value="">{tipoAutoDe({ serial: m.serial, nome: m.nome, modelo: m.modelo })} · automático</option>
                    {classes.map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
                  </select>
                </td>
                <td className="px-2 py-1">{m.modelo}</td>
                <td className="px-2 py-1 text-xs">{m.serial}</td>
                <td className="px-2 py-1">
                  <select
                    value={m.fazenda}
                    disabled={salvar.isPending}
                    onChange={(e) => salvar.mutate({ serial: m.serial, fazenda: e.target.value })}
                    className="rounded border px-2 py-1"
                  >
                    <option value="">— sem fazenda —</option>
                    {(faz.data ?? []).map((f) => <option key={f.id} value={f.sigla}>{f.sigla} · {f.nome}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
