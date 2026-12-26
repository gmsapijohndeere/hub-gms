import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/hooks/use-auth";
import { FAZENDAS, nomeFazenda } from "@/lib/filtros";
import { cadastrarEConvidar, convidarUsuario, listUsuarios, PAPEIS, salvarUsuario, type AcaoConvite, type SituacaoUsuario, type Usuario } from "@/lib/usuarios";
import type { Role } from "@/lib/types";

export const Route = createFileRoute("/_app/usuarios")({
  head: () => ({ meta: [{ title: "Usuários — VAR GMS" }, { name: "description", content: "Quem tem acesso ao VAR GMS." }] }),
  component: UsuariosPage,
});

const SIT: Record<SituacaoUsuario, { nome: string; cor: string }> = {
  ATIVO: { nome: "Ativo", cor: "#3E5923" },
  CONVITE_PENDENTE: { nome: "Convite pendente", cor: "#B7791F" },
  SEM_CONVITE: { nome: "Sem convite", cor: "#6B6B6B" },
};
const dh = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Cuiaba" }) : "—");
const verde = { background: "#3E5923", color: "#F1F0E7" } as const;

/** undefined = ainda não escolheu; nulo = todas; lista = só essas. */
type Escolha = string[] | null | undefined;
const nomesFazendas = (f: string[] | null) => (f ? f.map(nomeFazenda).join(", ") : "Todas as fazendas");

function EscolhaFazendas({ valor, onChange, ocupado = false }: { valor: Escolha; onChange: (v: Escolha) => void; ocupado?: boolean }) {
  const pilula = (ligada: boolean) => `h-9 rounded-full border px-3 text-xs font-medium disabled:opacity-50 ${ligada ? "border-secondary bg-secondary text-secondary-foreground" : "bg-background"}`;
  const alterna = (c: string) => {
    const atual = valor ?? [], nova = atual.includes(c) ? atual.filter((x) => x !== c) : [...atual, c].sort();
    onChange(nova.length ? nova : undefined);
  };
  return (
    <div role="group" aria-label="Fazendas que a pessoa vê" className="flex flex-wrap items-center gap-1.5">
      {FAZENDAS.map((x) => <button key={x.codigo} type="button" disabled={ocupado} aria-pressed={!!valor?.includes(x.codigo)} onClick={() => alterna(x.codigo)} className={pilula(!!valor?.includes(x.codigo))}>{x.nome}</button>)}
      <button type="button" disabled={ocupado} aria-pressed={valor === null} onClick={() => onChange(valor === null ? undefined : null)} className={pilula(valor === null)}>Todas as fazendas</button>
    </div>
  );
}

function UsuariosPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const admin = user?.role === "admin" && !user.demo;
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [papel, setPapel] = useState<Role>("leitor");
  const [fazendas, setFazendas] = useState<Escolha>(undefined);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);

  const q = useQuery({ queryKey: ["usuarios"], queryFn: listUsuarios, enabled: admin, retry: false });
  const recarrega = () => void qc.invalidateQueries({ queryKey: ["usuarios"] });
  const ok = (texto: string) => setAviso({ tipo: "ok", texto });
  const erro = (e: unknown) => setAviso({ tipo: "erro", texto: (e as Error).message });

  const convida = useMutation({
    mutationFn: (v: { acao: AcaoConvite; email: string; nome?: string; papel?: Role; fazendas?: string[] | null }) =>
      v.acao === "convidar" ? cadastrarEConvidar(v.email, v.nome ?? "", v.papel ?? "leitor", v.fazendas ?? null) : convidarUsuario(v.acao, v.email, v.nome ?? ""),
    onSuccess: (r, v) => {
      recarrega();
      if (r.modo === "link" && r.link) { setLink({ email: v.email, url: r.link }); return; }
      ok(r.modo === "convite"
        ? `Convite enviado para ${v.email}. A pessoa abre o e-mail, cria a senha e já entra.`
        : `${v.email} já tinha conta: enviei um e-mail para criar/trocar a senha.`);
      if (v.acao === "convidar") { setEmail(""); setNome(""); setPapel("leitor"); setFazendas(undefined); }
    },
    onError: (e) => { recarrega(); erro(e); }, // a pessoa pode já estar cadastrada, só o e-mail falhou
  });
  const salva = useMutation({
    mutationFn: (u: { email: string; nome: string; papel: Role; ativo: boolean; fazendas: string[] | null }) => salvarUsuario(u.email, u.nome, u.papel, u.ativo, u.fazendas),
    onSuccess: () => { setAviso(null); recarrega(); },
    onError: erro,
  });

  if (!admin) {
    return (
      <div>
        <PageHeader grupo="Configurar" title="Usuários" />
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">Somente administradores gerenciam usuários.</p>
      </div>
    );
  }

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const ocupado = convida.isPending || salva.isPending;
  const pronto = emailOk && !ocupado && (papel !== "leitor" || fazendas !== undefined);

  return (
    <div>
      <PageHeader grupo="Configurar" title="Usuários" description="Quem tem acesso ao VAR GMS. O convite chega por e-mail e a pessoa cria a própria senha." />

      <form onSubmit={(e) => { e.preventDefault(); if (pronto) convida.mutate({ acao: "convidar", email: email.trim(), nome: nome.trim(), papel, fazendas: papel === "leitor" ? fazendas ?? null : null }); }}
        className="mb-5 grid gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto]">
        <b className="sm:col-span-2 lg:col-span-4">Convidar usuário</b>
        <label className="flex flex-col gap-1">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome e sobrenome" className="h-10 rounded border bg-background px-2" /></label>
        <label className="flex flex-col gap-1">E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@gmsagro.com.br" className="h-10 rounded border bg-background px-2" /></label>
        <label className="flex flex-col gap-1">Acesso
          <select value={papel} onChange={(e) => setPapel(e.target.value as Role)} className="h-10 rounded border bg-background px-2">
            {(Object.keys(PAPEIS) as Role[]).map((r) => <option key={r} value={r}>{PAPEIS[r].nome}</option>)}
          </select>
        </label>
        <button type="submit" disabled={!pronto} className="h-10 self-end rounded px-4 font-medium max-sm:order-last" style={{ ...verde, opacity: pronto ? 1 : 0.5 }}>
          {convida.isPending && convida.variables?.acao === "convidar" ? "Enviando…" : "Enviar convite"}
        </button>
        {papel === "leitor" ? (
          <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-4">
            <span>Fazendas que a pessoa vê</span>
            <EscolhaFazendas valor={fazendas} onChange={setFazendas} ocupado={ocupado} />
            <p className="text-xs text-muted-foreground">{fazendas === undefined ? "Escolha uma ou mais fazendas." : fazendas === null ? "Só consulta, com os dados de todas as fazendas." : `Só consulta, e só com os dados de ${nomesFazendas(fazendas)}.`}</p>
          </div>
        ) : <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">{PAPEIS[papel].desc}</p>}
      </form>

      {aviso && <p className={`mb-3 rounded border p-3 text-sm ${aviso.tipo === "ok" ? "border-green-700/40 bg-green-50 text-green-900" : "border-red-300 bg-red-50 text-red-800"}`}>{aviso.texto}</p>}
      {link && (
        <div className="mb-3 rounded border p-3 text-sm">
          <p className="mb-1">Link de acesso de <b>{link.email}</b> (uso único, expira). Envie só para essa pessoa:</p>
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded border bg-background px-2 py-1 text-xs" />
            <button onClick={() => { void navigator.clipboard?.writeText(link.url); ok("Link copiado."); }} className="rounded px-3 py-1" style={verde}>Copiar</button>
            <button onClick={() => setLink(null)} className="rounded border px-3 py-1">Fechar</button>
          </div>
        </div>
      )}
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.error && <p className="text-sm text-destructive">Usuários indisponíveis agora. O VAR tenta de novo sozinho.</p>}

      <div className="grid gap-3">
        {(q.data ?? []).map((u) => <LinhaUsuario key={u.email} u={u} eu={user?.email ?? ""} ocupado={ocupado}
          salvar={(p) => salva.mutate({ email: u.email, nome: u.nome, papel: u.papel, ativo: u.ativo, fazendas: u.fazendas, ...p })}
          enviar={(acao) => convida.mutate({ acao, email: u.email, nome: u.nome })} />)}
      </div>
    </div>
  );
}

function LinhaUsuario({ u, eu, ocupado, salvar, enviar }: { u: Usuario; eu: string; ocupado: boolean; salvar: (p: Partial<Pick<Usuario, "papel" | "ativo" | "fazendas">>) => void; enviar: (a: AcaoConvite) => void }) {
  const sou = u.email.toLowerCase() === eu.toLowerCase();
  const sit = SIT[u.situacao];
  const btn = "rounded border px-3 py-1.5 text-xs";
  const [editando, setEditando] = useState<Escolha | false>(false);
  return (
    <div className={`rounded-lg border bg-card p-3 text-sm ${u.ativo ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{u.nome || u.email}{sou && <span className="ml-2 text-xs font-normal text-muted-foreground">(você)</span>}</div>
          {u.nome && <div className="truncate text-muted-foreground">{u.email}</div>}
        </div>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: u.ativo ? sit.cor : "#9A9A9A" }}>{u.ativo ? sit.nome : "Desativado"}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-3">
        <div>Convite: {dh(u.convidadoEm)}</div>
        <div>Último acesso: {dh(u.ultimoAcesso)}</div>
        <div className="col-span-2 sm:col-span-1">Vê: <b className="font-semibold text-foreground">{nomesFazendas(u.fazendas)}</b></div>
      </div>
      {editando !== false && (
        <div className="mt-3 space-y-2 rounded-lg border bg-background p-3">
          <div className="text-xs">Fazendas que {u.nome || u.email} vê</div>
          <EscolhaFazendas valor={editando} onChange={setEditando} ocupado={ocupado} />
          <div className="flex gap-2">
            <button disabled={ocupado || editando === undefined} onClick={() => { if (editando !== undefined) { salvar({ fazendas: editando }); setEditando(false); } }} className={`${btn} disabled:opacity-50`} style={verde}>Salvar fazendas</button>
            <button onClick={() => setEditando(false)} className={btn}>Cancelar</button>
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select value={u.papel} disabled={ocupado || sou} onChange={(e) => salvar({ papel: e.target.value as Role })} className="h-9 rounded border bg-background px-2" title={PAPEIS[u.papel].desc}>
          {(Object.keys(PAPEIS) as Role[]).map((r) => <option key={r} value={r}>{PAPEIS[r].nome}</option>)}
        </select>
        {u.papel === "leitor" && editando === false && <button disabled={ocupado} onClick={() => setEditando(u.fazendas)} className={btn}>Escolher fazendas</button>}
        {u.ativo && u.situacao !== "ATIVO" && <button disabled={ocupado} onClick={() => enviar("reenviar")} className={btn} style={verde}>{u.situacao === "SEM_CONVITE" ? "Enviar convite" : "Reenviar convite"}</button>}
        {u.ativo && u.situacao === "ATIVO" && <button disabled={ocupado} onClick={() => enviar("redefinir")} className={btn}>Enviar nova senha</button>}
        {u.ativo && <button disabled={ocupado} onClick={() => enviar("link")} className={btn}>{u.situacao === "ATIVO" ? "Copiar link de nova senha" : "Copiar link"}</button>}
        {!sou && <button disabled={ocupado} onClick={() => salvar({ ativo: !u.ativo })} className={btn}>{u.ativo ? "Desativar acesso" : "Reativar"}</button>}
      </div>
    </div>
  );
}
