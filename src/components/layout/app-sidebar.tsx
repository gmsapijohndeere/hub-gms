import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3, Bell, BellRing, CalendarRange, ClipboardList, Database, Gauge, Handshake, LayoutDashboard, ListChecks, Map as MapIcon, PlusCircle, Sparkles, Target, Tractor, Users, Wifi } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { BrandMark, Simbolo } from "./brand";
import { useAuth } from "@/hooks/use-auth";
import { useLido } from "@/lib/lido";
import { useNaoLidas } from "@/lib/notificacoes";
import { podeLancar } from "@/lib/lancar";
import { VERSAO_ATUAL } from "@/lib/versoes";
import { useGravesRecentes } from "@/components/alertas/painel-graves";

const grupos = [
  { titulo: "", itens: [
    { title: "Visão geral", url: "/visao-geral", icon: LayoutDashboard },
    { title: "Lançar hectares", url: "/lancar", icon: PlusCircle, lanca: true },
    { title: "Relatório diário", url: "/resumo-diario", icon: ClipboardList },
    { title: "Mapa", url: "/mapa", icon: MapIcon },
    { title: "Notificações", url: "/notificacoes", icon: Bell },
    { title: "Novidades", url: "/novidades", icon: Sparkles },
  ] },
  { titulo: "Analisar", itens: [
    { title: "Máquinas", url: "/analisar-maquina", icon: Tractor },
    { title: "Conectividade", url: "/conectividade", icon: Wifi },
    { title: "Trabalho", url: "/analisar-trabalho", icon: BarChart3 },
    { title: "Terceiros", url: "/terceiros", icon: Handshake },
    { title: "Alertas", url: "/alertas", icon: BellRing },
    { title: "Seletiva", url: "/seletiva", icon: Target },
  ] },
  { titulo: "Planejar", itens: [
    { title: "Planejamento", url: "/planejamento", icon: CalendarRange },
    { title: "Andamento", url: "/andamento", icon: ListChecks },
  ] },
  { titulo: "Configurar", itens: [
    { title: "Cadastros", url: "/cadastros", icon: Database },
    { title: "Usuários", url: "/usuarios", icon: Users, admin: true },
    { title: "Sistema", url: "/sistema", icon: Gauge, gestao: true },
  ] },
] as const;

/** Menu de quem acessa só a própria fazenda: curto, na ordem do uso diário e sem telas da equipe (terceiros, planejamento, cadastros). */
const MENU_FAZENDA = ["/visao-geral", "/lancar", "/resumo-diario", "/andamento", "/mapa", "/seletiva", "/analisar-maquina", "/conectividade", "/alertas", "/notificacoes", "/novidades"];
const todosItens = grupos.flatMap((g) => [...g.itens]);
const menuFazenda = [{ titulo: "", itens: MENU_FAZENDA.map((u) => todosItens.find((i) => i.url === u)!) }];

export function AppSidebar() {
  const { state, setOpenMobile } = useSidebar();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { user } = useAuth();
  const ehAdmin = user?.role === "admin";
  const ehGestao = ehAdmin || user?.role === "editor";
  const daFazenda = user?.fazendas != null;
  const { versaoNova } = useLido(user?.email ?? "");
  const graves = useGravesRecentes(), naoLidas = useNaoLidas();
  const visiveis = daFazenda ? menuFazenda : grupos.map((g) => ({ ...g, itens: g.itens.filter((item) => (!("admin" in item && item.admin) || ehAdmin) && (!("gestao" in item && item.gestao) || ehGestao) && (!("lanca" in item && item.lanca) || podeLancar(user))) })).filter((g) => g.itens.length);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className={state === "collapsed" ? "h-14 items-center justify-center border-b p-0" : "h-24 items-center justify-center border-b p-0"}>
        {state === "collapsed" ? (
          <Simbolo className="h-9" />
        ) : (
          <BrandMark altura="h-[68px]" />
        )}
      </SidebarHeader>
      <SidebarContent className="gap-0 pt-2">
        {visiveis.map((g) => (
          <SidebarGroup key={g.titulo || "topo"} className="py-1">
            {g.titulo && <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.titulo}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {g.itens.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={path.startsWith(item.url)} tooltip={item.title}
                      className="data-[active=true]:bg-primary data-[active=true]:font-semibold data-[active=true]:text-foreground">
                      <Link to={item.url} onClick={() => setOpenMobile(false)}>
                        <item.icon className="size-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                    {item.url === "/notificacoes" && naoLidas > 0 && <SidebarMenuBadge className="bg-[#C23B22] !text-white">{naoLidas > 99 ? "99+" : naoLidas}</SidebarMenuBadge>}
                    {item.url === "/novidades" && versaoNova && <SidebarMenuBadge className="bg-primary !text-primary-foreground">nova</SidebarMenuBadge>}
                    {item.url === "/alertas" && graves > 0 && <SidebarMenuBadge className="bg-[#C23B22] !text-white">{graves}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className={state === "collapsed" ? "items-center border-t p-1.5" : "border-t p-3"}>
        <Link to="/novidades" onClick={() => setOpenMobile(false)} title={`VAR ${VERSAO_ATUAL}: ver novidades`} className="flex items-center gap-3 rounded-lg hover:bg-muted">
          <img src="/var-agronomo-rosto.webp" alt="" className={state === "collapsed" ? "size-9 rounded-full" : "size-14 shrink-0 rounded-full border-2 border-primary"} />
          {state !== "collapsed" && <div className="min-w-0 leading-tight"><div className="text-base font-bold text-secondary">VAR</div><div className="text-xs text-muted-foreground">Verificação Agrícola Remota</div><div className="mt-0.5 text-xs font-medium text-secondary underline underline-offset-2">Versão {VERSAO_ATUAL}</div></div>}
        </Link>
      </SidebarFooter>
    </Sidebar>
  );
}
