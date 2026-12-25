import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3, BellRing, CalendarRange, Database, Gauge, Handshake, LayoutDashboard, ListChecks, Map as MapIcon, Target, Tractor, Users } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { BrandMark } from "./brand";
import { useAuth } from "@/hooks/use-auth";
import { useGravesRecentes } from "@/components/alertas/painel-graves";

const grupos = [
  { titulo: "", itens: [
    { title: "Visão geral", url: "/visao-geral", icon: LayoutDashboard },
    { title: "Mapa", url: "/mapa", icon: MapIcon },
  ] },
  { titulo: "Analisar", itens: [
    { title: "Máquinas", url: "/analisar-maquina", icon: Tractor },
    { title: "Trabalho", url: "/analisar-trabalho", icon: BarChart3 },
    { title: "Terceiros", url: "/terceiros", icon: Handshake },
    { title: "Alertas", url: "/alertas", icon: BellRing },
    { title: "Seletiva", url: "/seletiva", icon: Target },
  ] },
  { titulo: "Planejar", itens: [
    { title: "Planejamento", url: "/planejamento", icon: CalendarRange, interno: true },
    { title: "Andamento", url: "/andamento", icon: ListChecks },
  ] },
  { titulo: "Configurar", itens: [
    { title: "Cadastros", url: "/cadastros", icon: Database, interno: true },
    { title: "Usuários", url: "/usuarios", icon: Users, admin: true },
    { title: "Sistema", url: "/sistema", icon: Gauge, gestao: true },
  ] },
] as const;

export function AppSidebar() {
  const { state, setOpenMobile } = useSidebar();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { user } = useAuth();
  const ehAdmin = user?.role === "admin";
  const ehGestao = ehAdmin || user?.role === "editor";
  const daFazenda = user?.fazendas != null; // acesso limitado: planejamento e cadastros são da equipe
  const graves = useGravesRecentes();
  const visiveis = grupos.map((g) => ({ ...g, itens: g.itens.filter((item) => (!("admin" in item && item.admin) || ehAdmin) && (!("gestao" in item && item.gestao) || ehGestao) && (!("interno" in item && item.interno) || !daFazenda)) })).filter((g) => g.itens.length);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b px-3 py-0">
        {state === "collapsed" ? (
          <div className="grid size-8 place-items-center rounded-md bg-primary font-bold text-foreground">G</div>
        ) : (
          <BrandMark />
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
                    {item.url === "/alertas" && graves > 0 && <SidebarMenuBadge className="bg-[#C23B22] text-white">{graves}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
