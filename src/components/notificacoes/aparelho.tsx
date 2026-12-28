import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCircle2, Send, Download, MoreVertical, Share, Smartphone, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useFiltros } from "@/lib/filtros";
import { aoMudarInstalacao, autorizacao, comoAplicativo, desligarAparelho, desligarOutro, ehIphone, estadoAparelho, instalar, ligarAparelho, pedirAutorizacao, podeInstalar, type EstadoAparelho } from "@/lib/aparelho";
import { enviarTeste, getConfigNotificacao, salvarPreferencias, type ConfigNotificacao, type Preferencias } from "@/lib/notificacoes";
import { cn } from "@/lib/utils";

export const TIPOS: { id: "graves" | "andamento" | "resumo"; nome: string; desc: string }[] = [
  { id: "graves", nome: "Alertas vermelhos", desc: "Na hora, quando a máquina acusa um problema grave" },
  { id: "andamento", nome: "Andamento da atividade", desc: "Operação que começou, talhão parado, colheita sem início até as 11h" },
  { id: "resumo", nome: "Relatório diário", desc: "1 hora depois que todas as máquinas param, a partir das 18h. Se a operação passar das 22h, chega às 6h" },
];

function Passo({ n, icone, children }: { n: number; icone?: React.ReactNode; children: React.ReactNode }) {
  return <li className="flex items-center gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{n}</span><span className="min-w-0 flex-1">{children}</span>{icone}</li>;
}

/** Depois de um "não", só a pessoa libera, nos ajustes; o navegador não mostra o pedido outra vez. */
function ComoLiberar() {
  return ehIphone() ? (
    <ol className="space-y-3 text-sm">
      <Passo n={1}>Abra os <b>Ajustes</b> do iPhone e toque em <b>Notificações</b></Passo>
      <Passo n={2}>Procure <b>VAR GMS</b> e ligue <b>Permitir Notificações</b></Passo>
      <Passo n={3}>Volte aqui e toque em <b>Tentar de novo</b></Passo>
    </ol>
  ) : (
    <ol className="space-y-3 text-sm">
      <Passo n={1}>Toque no ícone ao lado do endereço do site e abra <b>Permissões</b></Passo>
      <Passo n={2}>Em <b>Notificações</b>, escolha <b>Permitir</b></Passo>
      <Passo n={3}>Volte aqui e toque em <b>Tentar de novo</b></Passo>
    </ol>
  );
}

/** Como pôr o VAR na tela de início. No iPhone é obrigatório para receber notificação. */
function ComoInstalar() {
  return ehIphone() ? (
    <ol className="space-y-3 text-sm">
      <Passo n={1} icone={<Share className="size-5 text-secondary" />}>No Safari, toque em <b>Compartilhar</b></Passo>
      <Passo n={2} icone={<SquarePlus className="size-5 text-secondary" />}>Toque em <b>Adicionar à Tela de Início</b></Passo>
      <Passo n={3} icone={<img src="/icones/var-192.png" alt="" className="size-8 rounded-lg border" />}>Abra o VAR pelo ícone novo, entre com sua senha e volte aqui</Passo>
    </ol>
  ) : (
    <ol className="space-y-3 text-sm">
      <Passo n={1} icone={<MoreVertical className="size-5 text-secondary" />}>No Chrome, toque nos <b>três pontos</b></Passo>
      <Passo n={2} icone={<SquarePlus className="size-5 text-secondary" />}>Toque em <b>Adicionar à tela inicial</b></Passo>
    </ol>
  );
}

export function CartaoAparelho() {
  const qc = useQueryClient();
  const f = useFiltros();
  const q = useQuery({ queryKey: ["notif-config"], queryFn: getConfigNotificacao, retry: false });
  const [estado, setEstado] = useState<EstadoAparelho | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [, redesenhar] = useState(0);
  const [verPassos, setVerPassos] = useState(false);
  const [espera, setEspera] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(relogio.current), []);
  useEffect(() => aoMudarInstalacao(() => redesenhar((n) => n + 1)), []);
  const finais = (q.data?.aparelhos ?? []).map((a) => a.final).join("|");
  useEffect(() => { void estadoAparelho(finais ? finais.split("|") : []).then(setEstado); }, [finais, q.data]);

  const falhou = (e: unknown) => setAviso({ ok: false, texto: (e as Error).message });
  const recarrega = () => qc.invalidateQueries({ queryKey: ["notif-config"] });
  const conferir = async () => { const r = await q.refetch(); setEstado(await estadoAparelho((r.data?.aparelhos ?? []).map((a) => a.final))); return r.data; };
  const testar = useMutation({
    mutationFn: async () => {
      const antes = Date.now() - 5000;
      await enviarTeste();
      setEspera(true); relogio.current = setTimeout(() => setEspera(false), 60_000); // o banco aceita um teste por minuto
      setAviso({ ok: true, texto: "Teste enviado. Aguardando a entrega…" });
      for (let i = 0; i < 5; i++) {
        await new Promise((ok) => setTimeout(ok, 3000));
        const foi = ((await getConfigNotificacao()).aparelhos ?? []).filter((a) => a.ultimoEnvio && new Date(a.ultimoEnvio).getTime() >= antes);
        if (foi.length) return foi.map((a) => a.nome);
      }
      return [];
    },
    onSuccess: (n) => setAviso(n.length
      ? { ok: true, texto: `Teste entregue: ${n.join(", ")}. Se não apareceu na tela, veja o modo Foco ou Não Perturbe e os ajustes de notificação do VAR GMS.` }
      : { ok: false, texto: "O teste ainda não foi entregue. Toque em Ativar de novo e repita o teste." }),
    onError: falhou,
  });
  const ligar = useMutation({
    mutationFn: async ({ pedido, doZero }: { pedido: Promise<NotificationPermission>; doZero: boolean }) => {
      const p = await pedido;
      if (p === "denied") return "bloqueado" as const;
      if (p !== "granted") return "fechou" as const;
      const chave = q.data?.chave ?? (await q.refetch()).data?.chave;
      if (!chave) throw new Error("Sem conexão com o VAR agora. Tente de novo em instantes.");
      await ligarAparelho(chave, doZero);
      return "ligado" as const;
    },
    onSuccess: async (r) => {
      if (r === "ligado") { await conferir(); setAviso({ ok: true, texto: "Notificações ativadas neste aparelho." }); if (!espera) testar.mutate(); }
      else { setEstado(r === "bloqueado" ? "bloqueado" : "desligado"); setAviso(r === "fechou" ? { ok: false, texto: "O pedido foi fechado sem resposta. Toque em Ativar notificações e escolha Permitir." } : null); }
    },
    onError: falhou,
  });
  // o pedido abre aqui, no próprio toque: depois de qualquer espera o iPhone não mostra a janela
  const ativar = (doZero = false) => { setAviso(null); if (estado === "instalar" || estado === "sem-suporte") { setVerPassos(true); return; } ligar.mutate({ pedido: pedirAutorizacao(), doZero }); };
  const desligar = useMutation({ mutationFn: desligarAparelho, onSuccess: async () => { setAviso(null); await recarrega(); }, onError: falhou });
  const outro = useMutation({ mutationFn: desligarOutro, onSuccess: recarrega, onError: falhou });
  const prefs = useMutation({
    mutationFn: (p: Preferencias) => salvarPreferencias(p),
    onMutate: (p) => { const antes = qc.getQueryData<ConfigNotificacao>(["notif-config"]); if (antes) qc.setQueryData(["notif-config"], { ...antes, ...p }); return { antes }; },
    onError: (e, _p, c) => { if (c?.antes) qc.setQueryData(["notif-config"], c.antes); falhou(e); },
  });

  const c = q.data;
  const ligado = estado === "ligado", temAparelho = (c?.aparelhos.length ?? 0) > 0, perm = autorizacao();
  const muda = (p: Partial<Preferencias>) => c && prefs.mutate({ resumo: c.resumo, graves: c.graves, andamento: c.andamento, fazendas: c.fazendas, ...p });
  const doTopo = c?.fazendas ?? f.fazendas.map((x) => x.codigo);

  return (
    <section className="mb-5 overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", ligado ? "bg-primary text-foreground" : "bg-secondary text-secondary-foreground")}>{ligado ? <CheckCircle2 className="size-5" /> : <BellRing className="size-5" />}</span>
        <div className="min-w-0 flex-1 basis-40">
          <div className="font-semibold text-secondary">{ligado ? "Notificações ligadas neste aparelho" : "Receba os avisos no celular"}</div>
          <div className="text-sm text-muted-foreground">
            {q.error ? "Sem conexão com o VAR agora"
              : !estado ? "Verificando este aparelho…"
              : ligado ? "Chegam mesmo com o VAR fechado"
              : estado === "instalar" ? "O iPhone só mostra o pedido de autorização quando o VAR é aberto pelo ícone da tela de início"
              : estado === "bloqueado" ? "Bloqueadas neste aparelho. Libere nos ajustes para o VAR poder avisar"
              : estado === "sem-suporte" ? "Este navegador não recebe notificações. No Android, abra o VAR pelo Chrome"
              : perm === "granted" ? "Autorizadas, falta ativar neste aparelho" : "Toque em Ativar e escolha Permitir"}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-4">
        <Button className="h-12 whitespace-normal leading-tight" variant={ligado ? "outline" : "default"} onClick={() => ativar(ligado)} disabled={!estado || ligar.isPending}><BellRing className="size-4 shrink-0" />{ligar.isPending ? "Ativando…" : ligado ? "Ativar de novo" : estado === "bloqueado" ? "Tentar de novo" : estado === "instalar" ? "Como ativar" : "Ativar notificações"}</Button>
        <Button className="h-12 whitespace-normal leading-tight" variant={ligado ? "default" : "outline"} onClick={() => { setAviso(null); if (temAparelho) testar.mutate(); else setAviso({ ok: false, texto: "Ative as notificações primeiro. O teste vai sozinho logo depois." }); }} disabled={testar.isPending || espera}><Send className="size-4 shrink-0" />{testar.isPending ? "Enviando…" : espera ? "Teste enviado" : "Enviar teste"}</Button>
        {ligado && <button className="col-span-2 min-h-10 text-xs font-medium text-muted-foreground underline" onClick={() => desligar.mutate()} disabled={desligar.isPending}>Desligar neste aparelho</button>}
      </div>
      {aviso && <p className={cn("border-t px-4 py-2.5 text-sm", aviso.ok ? "bg-primary/15 text-secondary" : "bg-red-50 text-red-800")} role="status">{aviso.texto}</p>}

      {estado === "instalar" && <div className="border-t bg-muted/40 p-4"><ComoInstalar /></div>}
      {estado === "bloqueado" && <div className="border-t bg-muted/40 p-4"><ComoLiberar /></div>}
      {estado && estado !== "instalar" && !comoAplicativo() && (podeInstalar() ? (
        <button onClick={() => void instalar()} className="flex min-h-12 w-full items-center gap-3 border-t px-4 py-2 text-left text-sm font-medium text-secondary hover:bg-muted/50"><Download className="size-4" />Colocar o VAR na tela de início</button>
      ) : /Android/.test(navigator.userAgent) && (
        <div className="border-t"><button onClick={() => setVerPassos((v) => !v)} aria-expanded={verPassos} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-secondary"><Smartphone className="size-4" />Colocar o VAR na tela de início</button>{verPassos && <div className="px-4 pb-4"><ComoInstalar /></div>}</div>
      ))}

      {c && c.aparelhos.length > 0 && (
        <div className="space-y-1 border-t p-4">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">O que chega no celular</div>
          {TIPOS.map((t) => (
            <label key={t.id} className="flex min-h-12 cursor-pointer items-center justify-between gap-4 py-1">
              <span className="min-w-0"><span className="block text-sm font-medium">{t.nome}</span><span className="block text-xs text-muted-foreground">{t.desc}</span></span>
              <Switch checked={c[t.id]} onCheckedChange={(v) => muda({ [t.id]: v })} />
            </label>
          ))}
          {f.fazendas.length > 1 && (
            <div className="pt-2">
              <div className="mb-1.5 text-sm font-medium">Fazendas</div>
              <div className="flex flex-wrap gap-1.5">
                {f.fazendas.map((x) => { const on = doTopo.includes(x.codigo); return (
                  <button key={x.codigo} aria-pressed={on} onClick={() => { const n = on ? doTopo.filter((y) => y !== x.codigo) : [...doTopo, x.codigo]; if (n.length) muda({ fazendas: n.length === f.fazendas.length ? null : n }); }}
                    className={cn("h-9 rounded-full border px-3 text-xs font-medium", on ? "border-secondary bg-secondary text-secondary-foreground" : "bg-background")}>{x.nome}</button>); })}
              </div>
            </div>
          )}
          {c.aparelhos.length > 1 && (
            <div className="pt-3">
              <div className="mb-1 text-sm font-medium">Meus aparelhos</div>
              {c.aparelhos.map((a) => <div key={a.id} className="flex min-h-10 items-center justify-between gap-3 text-sm"><span>{a.nome} <span className="text-xs text-muted-foreground">desde {new Date(a.desde).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span></span><button onClick={() => outro.mutate(a.id)} className="min-h-10 px-2 text-xs font-medium underline">Desligar</button></div>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
