import { lerGuardado } from "@/lib/guardado";
import { useEffect } from "react";
import { pedirPdfDiario } from "@/lib/pdf-pedido";
import { pedirAlerta } from "@/lib/alerta-aviso";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { manterAparelho } from "@/lib/aparelho";
import { getConfigNotificacao, lerNotificacoes, useNaoLidas } from "@/lib/notificacoes";

/** Sino do topo, com o número de avisos que a pessoa ainda não leu. */
export function Sino() {
  const n = useNaoLidas();
  return (
    <Link to="/notificacoes" aria-label={n ? `Notificações: ${n} não lidas` : "Notificações"} className="relative grid size-10 shrink-0 place-items-center rounded-md hover:bg-white/15 md:size-9">
      <Bell className="size-5" />
      {n > 0 && <span className="absolute right-0 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#C23B22] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-secondary">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}

/** Fica no layout: abre a tela certa quando a pessoa toca no aviso do celular, marca como lido e mantém o aparelho registrado. */
export function OuvinteNotificacoes() {
  const router = useRouter();
  const qc = useQueryClient();
  const hash = useRouterState({ select: (r) => r.location.hash });
  const n = useNaoLidas();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const f = (e: MessageEvent) => { const d = e.data as { tipo?: string; url?: string } | null; if (d?.tipo === "abrir-notificacao" && d.url?.startsWith("/")) router.history.push(d.url); };
    navigator.serviceWorker.addEventListener("message", f);
    return () => navigator.serviceWorker.removeEventListener("message", f);
  }, [router]);

  useEffect(() => {
    const ids = /^#?n=([\d,]+)$/.exec(hash)?.[1]?.split(",").map(Number).filter((x) => x > 0);
    if (!ids?.length) return;
    if (window.location.pathname === "/resumo-diario") pedirPdfDiario();
    if (window.location.pathname === "/alertas") pedirAlerta(ids);
    router.history.replace(window.location.pathname + window.location.search);
    void lerNotificacoes(ids).then(() => { void qc.invalidateQueries({ queryKey: ["notificacoes"] }); void qc.invalidateQueries({ queryKey: ["pulso"] }); }).catch(() => undefined);
  }, [hash, qc, router]);

  useEffect(() => {
    let ligado = false;
    try { ligado = lerGuardado("var-gms:notif:v1") === "1"; } catch { /* sem armazenamento */ }
    if (!ligado) return;
    void getConfigNotificacao().then((c) => manterAparelho(c.chave, c.aparelhos.map((a) => a.final))).catch(() => undefined);
  }, []);

  useEffect(() => { // número no ícone da tela de início
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [n]);
  return null;
}
