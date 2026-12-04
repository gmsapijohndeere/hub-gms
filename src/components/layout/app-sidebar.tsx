import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3, CalendarRange, ClipboardList, Database, Tractor } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { BrandMark } from "./brand";

const items = [
  { title: "Analisar Máquina", url: "/analisar-maquina", icon: Tractor },
  { title: "Analisar Trabalho", url: "/analisar-trabalho", icon: BarChart3 },
  { title: "Andamento da Atividade", url: "/andamento", icon: ClipboardList },
  { title: "Planejamento", url: "/planejamento", icon: CalendarRange },
  { title: "Cadastros", url: "/cadastros", icon: Database },
] as const;

export function AppSidebar() {
  const { state } = useSidebar();
  const path = useRouterState({ select: (r) => r.location.pathname });
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-3">
        {state === "collapsed" ? (
          <div className="grid size-8 place-items-center rounded-md bg-primary font-bold text-secondary">G</div>
        ) : (
          <BrandMark />
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton asChild isActive={path.startsWith(item.url)} tooltip={item.title}>
                    <Link to={item.url}>
                      <item.icon className="size-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
