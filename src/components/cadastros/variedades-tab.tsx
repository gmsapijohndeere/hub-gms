import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCulturasRows, listNomesMaquina, listVariedadesRows, salvarVariedade, salvarVariedadeCor, salvarVariedadeDepara } from "@/lib/cadastros";
import { useAuth } from "@/hooks/use-auth";
import { CoresMapa } from "./cores-mapa";
import { corVariedade } from "@/lib/plantio";

export function VariedadesTab() {
  const qc = useQueryClient();
  const [cultura, setCultura] = useState("");
  const [nome, setNome] = useState("");
  const [ciclo, setCiclo] = useState("");
  const [emerg, setEmerg] = useState("");
  const [filtro, setFiltro] = useState("");
  const [busca, setBusca] = useState("");
  const [painel, setPainel] = useState<"" | "nomes" | "status">("");
  const [soSemCor, setSoSemCor] = useState(false);
  const [verLotes, setVerLotes] = useState(false);
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const cult = useQuery({ queryKey: ["culturas-rows"], queryFn: listCulturasRows });
  const q = useQuery({ queryKey: ["variedades-rows"], queryFn: listVariedadesRows });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["variedades-rows"] });
    void qc.invalidateQueries({ queryKey: ["variedades"] });
  };
  const novo = useMutation({
    mutationFn: () => salvarVariedade("", nome, cultura, ciclo ? Number(ciclo) : null, emerg ? Number(emerg) : null, true),
    onSuccess: () => { setNome(""); setCiclo(""); setEmerg(""); refresh(); },
  });
  const alterna = useMutation({
    mutationFn: (v: { id: string; nome: string; cultura: string; ativo: boolean }) => salvarVariedade(v.id, v.nome, v.cultura, null, null, v.ativo),
    onSuccess: refresh,
  });
  const cor = useMutation({
    mutationFn: (v: { id: string; cor: string | null }) => salvarVariedadeCor(v.id, v.cor),
    onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ["nomes-maquina"] }); void qc.invalidateQueries({ queryKey: ["plantio-talhoes"] }); },
  });
  const nomes = useQuery({ queryKey: ["nomes-maquina", "SOYBEANS"], queryFn: () => listNomesMaquina("SOYBEANS") });
  const dep = useMutation({
    mutationFn: (v: { nomeJd: string; id: number | null }) => salvarVariedadeDepara(v.nomeJd, v.id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["nomes-maquina"] }); void qc.invalidateQueries({ queryKey: ["plantio-talhoes"] }); },
  });
  // nomes com lote/código que já apontam para outra variedade: escondidos por padrão (ficam no painel de de-para)
  const aliases = new Set((nomes.data ?? []).filter((n) => n.variedadeId != null && n.nomeJd !== n.variedade).map((n) => n.nomeJd));
  const qtdNomes = new Map<number, number>();
  for (const n of nomes.data ?? []) if (n.variedadeId != null && n.nomeJd !== n.variedade) qtdNomes.set(n.variedadeId, (qtdNomes.get(n.variedadeId) ?? 0) + 1);
  const nomeCult = new Map((cult.data ?? []).map((c) => [c.codigo, c.nome]));
  const lista = (q.data ?? []).filter((v) => (!filtro || v.cultura === filtro) && (verLotes || !(v.cultura === "SOYBEANS" && aliases.has(v.nome))) && (!soSemCor || !v.cor) && (!busca || v.nome.toLowerCase().includes(busca.toLowerCase())));
  const ok = !!cultura && !!nome.trim();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
        <b className="w-full">Nova variedade</b>
        <label className="flex flex-col">Cultura
          <select value={cultura} onChange={(e) => setCultura(e.target.value)} className="rounded border px-2 py-1">
            <option value="">Selecione…</option>
            {(cult.data ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
          </select>
        </label>
        <label className="flex flex-col">Variedade / híbrido<input value={nome} onChange={(e) => setNome(e.target.value)} className="w-56 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Ciclo (dias)<input inputMode="numeric" value={ciclo} onChange={(e) => setCiclo(e.target.value)} className="w-24 rounded border px-2 py-1" /></label>
        <label className="flex flex-col">Emergência (dias)<input inputMode="numeric" value={emerg} onChange={(e) => setEmerg(e.target.value)} className="w-24 rounded border px-2 py-1" /></label>
        <button disabled={!ok || novo.isPending} onClick={() => novo.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: ok ? 1 : 0.5 }}>Adicionar variedade</button>
      </div>
      {novo.error && <p className="text-red-600">Erro ao salvar: {(novo.error as Error).message}</p>}
      {alterna.error && <p className="text-red-600">Erro ao salvar: {(alterna.error as Error).message}</p>}
      {cor.error && <p className="text-red-600">Erro ao salvar cor: {(cor.error as Error).message} (rode o SQL plantio_v3 no Supabase)</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        <input placeholder="Buscar variedade" value={busca} onChange={(e) => setBusca(e.target.value)} className="rounded border px-2 py-1" />
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="rounded border px-2 py-1">
          <option value="">Todas as culturas</option>
          {(cult.data ?? []).map((c) => <option key={c.codigo} value={c.codigo}>{c.nome}</option>)}
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={verLotes} onChange={(e) => setVerLotes(e.target.checked)} /> Mostrar nomes com lote ({aliases.size})</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={soSemCor} onChange={(e) => setSoSemCor(e.target.checked)} /> Só sem cor</label>
        <button onClick={() => setPainel(painel === "nomes" ? "" : "nomes")} className="rounded border px-3 py-1" style={painel === "nomes" ? { background: "#3E5923", color: "#F1F0E7" } : {}}>Nomes da máquina (de-para)</button>
        <button onClick={() => setPainel(painel === "status" ? "" : "status")} className="rounded border px-3 py-1" style={painel === "status" ? { background: "#3E5923", color: "#F1F0E7" } : {}}>Cores do mapa por situação</button>
      </div>
      {painel === "status" && <CoresMapa />}
      {painel === "nomes" && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="mb-2 text-muted-foreground">
            O monitor da máquina grava a variedade com lote e código (ex.: <i>GUEPARDO LOTE 3266768006</i>). Associe cada nome à variedade padrão para que os relatórios somem tudo na mesma variedade e usem a mesma cor.
            Os dados da máquina nunca são alterados. Soja — já vem preenchido automaticamente onde o nome base bate; confira e corrija o que faltar.
          </p>
          {nomes.isLoading && <p>Carregando…</p>}
          {nomes.error && <p className="text-red-600">Erro: {(nomes.error as Error).message} (rode o SQL plantio_v3 no Supabase)</p>}
          {dep.error && <p className="text-red-600">Erro ao salvar: {(dep.error as Error).message}</p>}
          <div className="max-h-96 overflow-auto">
            <table className="w-full">
              <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Nome na máquina", "ha", "Talhões", "Variedade padrão", "Cor"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
              <tbody>
                {(nomes.data ?? []).map((n) => (
                  <tr key={n.nomeJd} className="border-t">
                    <td className="px-2 py-1 font-medium">{n.nomeJd}</td>
                    <td className="px-2 py-1">{n.ha.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</td>
                    <td className="px-2 py-1">{n.talhoes}</td>
                    <td className="px-2 py-1">
                      <select value={n.variedadeId ?? ""} disabled={!podeEditar || dep.isPending} onChange={(e) => dep.mutate({ nomeJd: n.nomeJd, id: e.target.value ? Number(e.target.value) : null })} className="max-w-56 rounded border px-2 py-0.5">
                        <option value="">— sem variedade —</option>
                        {(q.data ?? []).filter((v) => v.cultura === "SOYBEANS" && (v.ativo || v.id === String(n.variedadeId))).map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1"><span className="inline-block h-4 w-8 rounded border" style={{ background: n.cor ?? "transparent" }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Variedade", "Cultura", "Cor no mapa", "Situação", ""].map((h) => <th key={h} className="px-2 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {lista.map((v) => (
              <tr key={v.id} className="border-t">
                <td className="px-2 py-1">{v.nome}{(qtdNomes.get(Number(v.id)) ?? 0) > 0 && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">+{qtdNomes.get(Number(v.id))} nomes da máquina</span>}</td>
                <td className="px-2 py-1">{nomeCult.get(v.cultura) ?? v.cultura}</td>
                <td className="px-2 py-1">
                  <span className="flex items-center gap-2">
                    <CorInput valor={v.cor ?? corVariedade({ nome: v.nome, cor: null, id: Number(v.id) })} disabled={!podeEditar} onSalvar={(c) => cor.mutate({ id: v.id, cor: c })} />
                    {!v.cor && <span className="text-xs text-muted-foreground">automática</span>}
                    {v.cor && podeEditar && <button onClick={() => cor.mutate({ id: v.id, cor: null })} className="text-xs text-muted-foreground underline">limpar</button>}
                  </span>
                </td>
                <td className="px-2 py-1">{v.ativo ? "Ativa" : "Inativa"}</td>
                <td className="px-2 py-1"><button disabled={alterna.isPending} onClick={() => alterna.mutate({ id: v.id, nome: v.nome, cultura: v.cultura, ativo: !v.ativo })} className="rounded border px-2 py-0.5 text-xs">{v.ativo ? "Inativar" : "Ativar"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Seletor de cor que só grava quando o usuário para de arrastar (evita uma chamada por pixel). */
function CorInput({ valor, disabled, onSalvar }: { valor: string; disabled: boolean; onSalvar: (c: string) => void }) {
  const [v, setV] = useState(valor);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setV(valor), [valor]);
  const muda = (c: string) => {
    setV(c);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => onSalvar(c.toUpperCase()), 700);
  };
  return <input type="color" value={v} disabled={disabled} onChange={(e) => muda(e.target.value)} className="h-7 w-10 cursor-pointer rounded border" title="Cor da variedade nos mapas" />;
}
