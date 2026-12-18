import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listMaquinas } from "@/lib/maquina";
import {
  QK_CLASSES, classificar, removerRegraClasse, salvarClasse, salvarRegraClasse, useClassesMaquina, type RegraClasse,
} from "@/lib/maquina-classe";

const CAMPO = { nome: "Nome da máquina", modelo: "Modelo" } as const;
const OPER = { contem: "contém", comeca: "começa com", igual: "é igual a" } as const;
const campo = "rounded border px-2 py-1 text-sm";

function LinhaRegra({ g, ocupado, onSalvar, onRemover }: { g: RegraClasse; ocupado: boolean; onSalvar: (g: RegraClasse) => void; onRemover: (id: number) => void }) {
  const [x, setX] = useState(g);
  const sujo = JSON.stringify(x) !== JSON.stringify(g);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
      <span className="text-muted-foreground">Quando</span>
      <select value={x.campo} onChange={(e) => setX({ ...x, campo: e.target.value as RegraClasse["campo"] })} className={campo}>
        {Object.entries(CAMPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <select value={x.operador} onChange={(e) => setX({ ...x, operador: e.target.value as RegraClasse["operador"] })} className={campo}>
        {Object.entries(OPER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <input value={x.valor} onChange={(e) => setX({ ...x, valor: e.target.value })} className={`${campo} w-28`} aria-label="Texto" />
      <label className="flex items-center gap-1 text-xs text-muted-foreground">Prioridade
        <input type="number" value={x.prioridade} onChange={(e) => setX({ ...x, prioridade: Number(e.target.value) })} className={`${campo} w-16`} />
      </label>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={x.ativo} onChange={(e) => setX({ ...x, ativo: e.target.checked })} /> Ativa</label>
      <div className="ml-auto flex gap-2">
        {sujo && <button disabled={ocupado || !x.valor.trim()} onClick={() => onSalvar(x)} className="rounded px-3 py-1 text-xs font-medium" style={{ background: "#3E5923", color: "#F1F0E7" }}>Salvar</button>}
        <button disabled={ocupado} onClick={() => onRemover(g.id)} className="rounded border px-2 py-1 text-xs text-muted-foreground hover:bg-muted">Remover</button>
      </div>
    </div>
  );
}

function NovaRegra({ classe, ocupado, onSalvar }: { classe: string; ocupado: boolean; onSalvar: (g: Omit<RegraClasse, "id"> & { id: null }) => void }) {
  const [c, setC] = useState<RegraClasse["campo"]>("modelo");
  const [o, setO] = useState<RegraClasse["operador"]>("igual");
  const [v, setV] = useState("");
  const [p, setP] = useState(30);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm">
      <span className="text-muted-foreground">Nova regra:</span>
      <select value={c} onChange={(e) => setC(e.target.value as RegraClasse["campo"])} className={campo}>{Object.entries(CAMPO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <select value={o} onChange={(e) => setO(e.target.value as RegraClasse["operador"])} className={campo}>{Object.entries(OPER).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="ex.: S690" className={`${campo} w-28`} />
      <label className="flex items-center gap-1 text-xs text-muted-foreground">Prioridade <input type="number" value={p} onChange={(e) => setP(Number(e.target.value))} className={`${campo} w-16`} /></label>
      <button disabled={ocupado || !v.trim()} onClick={() => { onSalvar({ id: null, classe, campo: c, operador: o, valor: v.trim(), prioridade: p, ativo: true }); setV(""); }}
        className="rounded px-3 py-1 text-xs font-medium disabled:opacity-50" style={{ background: "#3E5923", color: "#F1F0E7" }}>Adicionar</button>
    </div>
  );
}

export function ClassesTab() {
  const qc = useQueryClient();
  const { classes, regras, manual, faltaSql } = useClassesMaquina();
  const maq = useQuery({ queryKey: ["maquinas"], queryFn: listMaquinas });
  const [novo, setNovo] = useState("");
  const invalida = () => void qc.invalidateQueries({ queryKey: QK_CLASSES });
  const m1 = useMutation({ mutationFn: (v: { codigo: string | null; nome: string; ordem: number; ativo: boolean }) => salvarClasse(v.codigo, v.nome, v.ordem, v.ativo), onSuccess: invalida });
  const m2 = useMutation({ mutationFn: (g: Omit<RegraClasse, "id"> & { id: number | null }) => salvarRegraClasse(g), onSuccess: invalida });
  const m3 = useMutation({ mutationFn: (id: number) => removerRegraClasse(id), onSuccess: invalida });
  const ocupado = m1.isPending || m2.isPending || m3.isPending || faltaSql;
  const erro = (m1.error ?? m2.error ?? m3.error) as Error | null;

  const contagem = useMemo(() => {
    const n = new Map<string, number>();
    for (const m of (maq.data ?? []).filter((x) => !x.arquivada)) { const c = classificar({ nome: m.nome, modelo: m.modelo, manual: manual[m.serial] }, regras); n.set(c, (n.get(c) ?? 0) + 1); }
    return n;
  }, [maq.data, manual, regras]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        O <b>tipo</b> da máquina (Pulverizadores, Distribuidores, Tratores…) aparece em português nos filtros e relatórios. Cada máquina recebe o primeiro tipo cujas
        regras combinam com o nome ou o modelo dela (menor prioridade primeiro); dá para forçar o tipo de uma máquina específica em Máquinas.
      </p>
      {faltaSql && (
        <div className="rounded-lg border p-3 text-sm" style={{ background: "#F7F4E6" }}>
          As regras abaixo são as do padrão. Para editar, rode o SQL <b>classes_maquina_v1</b> no SQL Editor do Supabase e recarregue.
        </div>
      )}
      {erro && <p className="text-sm text-red-600">Erro ao salvar: {erro.message}</p>}
      {classes.map((c) => {
        const rs = regras.filter((g) => g.classe === c.codigo);
        return (
          <section key={c.codigo} className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
              <h3 className="text-base font-bold text-secondary">{c.nome}</h3>
              <span className="text-xs text-muted-foreground">{contagem.get(c.codigo) ?? 0} máquinas</span>
              {!c.ativo && <span className="text-xs text-muted-foreground">(inativo)</span>}
            </div>
            {rs.length === 0 && <p className="mb-2 text-sm text-muted-foreground">{c.codigo === "OUTROS" ? "Recebe as máquinas que nenhuma regra reconhece." : "Sem regras: nenhuma máquina cai neste tipo."}</p>}
            {rs.map((g) => <LinhaRegra key={`${g.id}-${g.valor}-${g.campo}-${g.operador}-${g.prioridade}-${g.ativo}`} g={g} ocupado={ocupado} onSalvar={(x) => m2.mutate(x)} onRemover={(id) => m3.mutate(id)} />)}
            {c.codigo !== "OUTROS" && <NovaRegra classe={c.codigo} ocupado={ocupado} onSalvar={(g) => m2.mutate(g)} />}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Novo tipo (ex.: Caminhões)" className={`${campo} w-64`} />
        <button disabled={ocupado || !novo.trim()} onClick={() => { m1.mutate({ codigo: null, nome: novo.trim(), ordem: 60, ativo: true }); setNovo(""); }}
          className="rounded px-3 py-1 text-sm font-medium disabled:opacity-50" style={{ background: "#3E5923", color: "#F1F0E7" }}>+ Novo tipo</button>
      </div>
    </div>
  );
}
