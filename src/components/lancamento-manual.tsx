import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { excluirManual, listManual, salvarManual } from "@/lib/andamento";

const fmt = (v: number | null | undefined, d = 1) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const br = (d: string) => (d ? d.split("-").reverse().join("/") : "—");
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Lançamento manual de área aplicada, para o que a máquina não registrou (ou ainda não sincronizou).
 * Regra: o realizado do talhão é o MAIOR entre a área da máquina e a soma dos lançamentos manuais;
 * quando a máquina alcança o valor, ela passa a valer sozinha (o lançamento fica no histórico).
 */
export function LancamentoManual(p: {
  planejamentoId: number; titulo: string; meta: number; maquinaHa: number | null; podeEditar: boolean;
  onClose: () => void; onMudou: () => void;
}) {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ["manual", p.planejamentoId], queryFn: () => listManual(p.planejamentoId) });
  const [ha, setHa] = useState("");
  const [dia, setDia] = useState(hoje());
  const [obs, setObs] = useState("");
  const [editId, setEditId] = useState<number | null>(null);

  const atualizar = () => { void qc.invalidateQueries({ queryKey: ["manual", p.planejamentoId] }); p.onMudou(); };
  const salvar = useMutation({
    mutationFn: () => salvarManual({ planejamentoId: p.planejamentoId, ha: Number(ha.replace(",", ".")), dia, obs, id: editId }),
    onSuccess: () => { setHa(""); setObs(""); setEditId(null); setDia(hoje()); atualizar(); },
  });
  const excluir = useMutation({ mutationFn: (id: number) => excluirManual(id), onSuccess: atualizar });

  const soma = (lista.data ?? []).reduce((s, l) => s + l.ha, 0);
  const haNum = Number(ha.replace(",", "."));
  const valido = Number.isFinite(haNum) && haNum > 0 && !!dia;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={p.onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg bg-white p-4 text-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-start justify-between gap-2">
          <h3 className="text-base font-bold" style={{ color: "#3E5923" }}>Lançamento manual — {p.titulo}</h3>
          <button onClick={p.onClose} className="rounded border px-2 py-0.5">Fechar</button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Use quando a aplicação foi feita mas a máquina não registrou. O realizado do talhão é o <b>maior</b> entre a máquina e o manual:
          quando a máquina sincronizar e alcançar o valor, ela passa a valer sozinha.
        </p>
        <div className="mb-3 grid grid-cols-3 gap-2 text-center">
          {[["Meta (ha)", fmt(p.meta)], ["Máquina (ha)", p.maquinaHa == null ? "—" : fmt(p.maquinaHa)], ["Manual (ha)", fmt(soma)]].map(([k, v]) => (
            <div key={k} className="rounded border p-2"><div className="text-xs text-muted-foreground">{k}</div><div className="font-bold">{v}</div></div>
          ))}
        </div>

        {p.podeEditar ? (
          <div className="mb-3 space-y-2 rounded border p-2">
            <div className="flex flex-wrap gap-2">
              <label>Área (ha) <input value={ha} onChange={(e) => setHa(e.target.value)} inputMode="decimal" className="ml-1 w-24 rounded border px-2 py-1" placeholder="0,0" /></label>
              <label>Data <input type="date" value={dia} max={hoje()} onChange={(e) => setDia(e.target.value)} className="ml-1 rounded border px-2 py-1" /></label>
            </div>
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (ex.: máquina sem JDLink, aplicado por terceiro)" className="w-full rounded border px-2 py-1" />
            <div className="flex gap-2">
              <button disabled={!valido || salvar.isPending} onClick={() => salvar.mutate()} className="rounded px-3 py-1" style={{ background: "#3E5923", color: "#F1F0E7", opacity: valido ? 1 : 0.5 }}>
                {editId ? "Salvar alteração" : "Lançar"}
              </button>
              {editId && <button onClick={() => { setEditId(null); setHa(""); setObs(""); setDia(hoje()); }} className="rounded border px-3 py-1">Cancelar edição</button>}
            </div>
            {salvar.error && <p className="text-red-600">Erro: {(salvar.error as Error).message}</p>}
          </div>
        ) : <p className="mb-3 text-xs">Seu perfil só permite visualizar.</p>}

        <table className="w-full">
          <thead style={{ background: "#3E5923", color: "#F1F0E7" }}><tr>{["Data", "ha", "Observação", ""].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {lista.isLoading && <tr><td colSpan={4} className="px-2 py-2">Carregando…</td></tr>}
            {(lista.data ?? []).length === 0 && !lista.isLoading && <tr><td colSpan={4} className="px-2 py-2 text-muted-foreground">Nenhum lançamento manual.</td></tr>}
            {(lista.data ?? []).map((l) => (
              <tr key={l.id} className="border-t">
                <td className="px-2 py-1">{br(l.dia)}</td>
                <td className="px-2 py-1">{fmt(l.ha)}</td>
                <td className="px-2 py-1">{l.observacao || "—"}<div className="text-xs text-muted-foreground">{l.criadoPor}</div></td>
                <td className="whitespace-nowrap px-2 py-1">
                  {p.podeEditar && (
                    <>
                      <button onClick={() => { setEditId(l.id); setHa(String(l.ha).replace(".", ",")); setDia(l.dia); setObs(l.observacao); }} className="mr-1 rounded border px-2 py-0.5 text-xs">Editar</button>
                      <button disabled={excluir.isPending} onClick={() => { if (confirm("Excluir este lançamento?")) excluir.mutate(l.id); }} className="rounded border px-2 py-0.5 text-xs">Excluir</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {excluir.error && <p className="mt-2 text-red-600">Erro: {(excluir.error as Error).message}</p>}
      </div>
    </div>
  );
}
