import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus } from "lucide-react";
import { ChipConexao, orientacaoConexao } from "@/components/sistema/pecas";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { FAZENDAS } from "@/lib/filtros";
import { QK_PARCEIROS, listParceiros, salvarParceiro, type Parceiro } from "@/lib/terceiras";
import { cn } from "@/lib/utils";

const campo = "h-10 w-full rounded-md border bg-card px-2 text-base outline-none focus:ring-2 focus:ring-ring md:h-9 md:text-sm";
const nomeFaz = (c: string) => FAZENDAS.find((x) => x.codigo === c)?.nome ?? c;
const dma = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "");

function Formulario({ p, onFechar }: { p: Parceiro | null; onFechar: () => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(p?.nome ?? "");
  const [sigla, setSigla] = useState(p?.sigla ?? "");
  const [fazendas, setFazendas] = useState<string[]>(p?.fazendas ?? []);
  const [ativo, setAtivo] = useState(p?.ativo ?? true);
  const [org, setOrg] = useState(p?.orgId ?? "");
  const m = useMutation({
    mutationFn: () => salvarParceiro({ codigo: p?.codigo ?? null, nome: nome.trim(), sigla, fazendas, ativo, orgId: org.trim() || null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: QK_PARCEIROS });
      ["terceiras", "maquinas", "maquinas-status"].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      onFechar();
    },
  });
  const orgInvalida = org.trim() !== "" && !/^\d{3,12}$/.test(org.trim());
  const enviar = (e: FormEvent) => { e.preventDefault(); if (nome.trim() && !orgInvalida) m.mutate(); };
  const alternar = (c: string) => setFazendas((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));

  return (
    <form onSubmit={enviar} className="space-y-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Nome do parceiro</span>
          <input autoFocus={!p} required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: Agro Colheitas" className={campo} /></label>
        <label className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Sigla</span>
          <input value={sigla} maxLength={6} onChange={(e) => setSigla(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="ex.: AC" className={campo} /></label>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Nome genérico das máquinas: <b className="text-foreground">TC {sigla ? `${sigla} ` : ""}01 - S770</b></p>
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Fazendas que colhe</legend>
        <div className="flex flex-wrap gap-2">
          {FAZENDAS.map((f) => { const on = fazendas.includes(f.codigo); return (
            <button type="button" key={f.codigo} aria-pressed={on} onClick={() => alternar(f.codigo)} className={cn("inline-flex h-10 items-center gap-1.5 rounded-full border px-3 md:h-8", on ? "border-secondary bg-secondary text-secondary-foreground" : "bg-card text-muted-foreground")}>{on && <Check className="size-3.5" />}{f.nome}</button>); })}
        </div>
      </fieldset>
      <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Número da organização na John Deere (só se o VAR não achar sozinho)</span>
        <input value={org} inputMode="numeric" onChange={(e) => setOrg(e.target.value)} placeholder="deixe em branco" className={cn(campo, "sm:max-w-60")} />
        {orgInvalida && <span className="block text-xs text-destructive">Use só números.</span>}</label>
      <label className="flex min-h-10 items-center gap-3"><Switch checked={ativo} onCheckedChange={setAtivo} />
        <span>{ativo ? "Ativo" : "Inativo"}<span className="block text-xs text-muted-foreground">Inativo, as máquinas dele saem do painel e dos alertas; o que já colheram continua nos relatórios.</span></span></label>
      {m.error && <p role="alert" className="text-sm text-destructive">Não foi possível salvar: {(m.error as Error).message}.</p>}
      <div className="flex gap-2"><Button type="submit" className="h-10 flex-1 sm:flex-none md:h-9" disabled={m.isPending || !nome.trim() || orgInvalida}>{m.isPending ? "Salvando…" : p ? "Salvar" : "Adicionar parceiro"}</Button>
        <Button type="button" variant="outline" className="h-10 md:h-9" onClick={onFechar} disabled={m.isPending}>Cancelar</Button></div>
    </form>
  );
}

function Cartao({ p, podeEditar }: { p: Parceiro; podeEditar: boolean }) {
  const [editando, setEditando] = useState(false);
  const outros = p.codigo === "outros";
  const falta = outros ? null : orientacaoConexao(p.conexao);
  if (editando) return <section className="rounded-xl border border-secondary bg-card p-4 shadow-sm"><h3 className="mb-3 text-base font-bold text-secondary">Editar {p.nome}</h3><Formulario p={p} onFechar={() => setEditando(false)} /></section>;
  return (
    <section className={cn("flex flex-col rounded-xl border bg-card p-4 text-sm shadow-sm", !p.ativo && "opacity-70")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="text-base font-bold leading-tight text-secondary">{p.nome}{!p.ativo && <span className="ml-2 text-xs font-medium text-muted-foreground">inativo</span>}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{outros ? p.observacao : p.sigla ? <>sigla <b className="text-foreground">{p.sigla}</b> · máquinas viram TC {p.sigla} 01 - S770</> : "sem sigla"}</p></div>
        {podeEditar && !outros && <button onClick={() => setEditando(true)} aria-label={`Editar ${p.nome}`} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-muted md:h-8"><Pencil className="size-3.5" />Editar</button>}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        <div><dt className="text-xs text-muted-foreground">Máquinas</dt><dd className="text-lg font-bold tabular-nums text-secondary">{p.maquinas}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Na GMS agora</dt><dd className="text-lg font-bold tabular-nums" style={{ color: p.emUso ? "#3E7F1F" : undefined }}>{p.emUso}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Última vez aqui</dt><dd className="text-lg font-bold tabular-nums">{dma(p.ultimaColheita) || "—"}</dd></div>
      </dl>
      {!outros && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs text-muted-foreground">Colhe em</span>
            {p.fazendas.length ? p.fazendas.map((f) => <span key={f} className="rounded-full bg-primary/25 px-2.5 py-0.5 text-xs font-medium">{nomeFaz(f)}</span>) : <span className="text-xs">nenhuma fazenda marcada</span>}</div>
          <div className="mt-3 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">John Deere</span><ChipConexao conexao={p.conexao} />{p.orgNome && <span className="text-xs text-muted-foreground">{p.orgNome}</span>}</div>
            {falta && <p className="mt-2 text-xs text-muted-foreground">{falta}</p>}
          </div>
        </>
      )}
    </section>
  );
}

/** Empresas que colhem para a GMS com máquinas próprias. */
export function ParceirosTab() {
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const q = useQuery({ queryKey: QK_PARCEIROS, queryFn: listParceiros, retry: false });
  const [novo, setNovo] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">Empresas que colhem para a GMS com máquinas próprias. A sigla entra no nome genérico das máquinas e as fazendas dizem onde cada uma colhe.</p>
        {podeEditar && !novo && <Button className="h-10 w-full sm:w-auto md:h-9" onClick={() => setNovo(true)}><Plus className="size-4" />Adicionar parceiro</Button>}
      </div>
      {novo && <section className="max-w-2xl rounded-xl border border-secondary bg-card p-4 shadow-sm"><h3 className="mb-3 text-base font-bold text-secondary">Novo parceiro</h3><Formulario p={null} onFechar={() => setNovo(false)} /></section>}
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.error && <p className="text-sm text-destructive">Não foi possível ler os parceiros: {(q.error as Error).message}.</p>}
      <div className="grid items-start gap-4 md:grid-cols-2">{(q.data ?? []).map((p) => <Cartao key={p.codigo} p={p} podeEditar={podeEditar} />)}</div>
    </div>
  );
}
