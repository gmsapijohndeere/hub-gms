import { useNavigate, useRouterState } from "@tanstack/react-router";
import { format } from "date-fns";
import { CalendarDays, LogOut, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { BrandMark } from "./brand";
import { Sino } from "@/components/notificacoes/sino";
import { useAuth } from "@/hooks/use-auth";
import { PERIODOS, SAFRAS, useFiltros, type Periodo } from "@/lib/filtros";
import { useEstadoDado } from "@/lib/pulso";

const roleLabel = { admin: "Admin", editor: "Editor", leitor: "Leitor" } as const;
/** Quais filtros globais cada tela usa (o que não se aplica fica escondido). */
const USO: Record<string, { safra?: boolean; fazenda?: boolean; periodo?: boolean }> = {
  "/visao-geral": { safra: true, fazenda: true },
  "/mapa": { safra: true, fazenda: true },
  "/andamento": { safra: true, fazenda: true },
  "/planejamento": { safra: true },
  "/terceiros": { safra: true, fazenda: true },
  "/seletiva": { fazenda: true },
  "/conectividade": { fazenda: true },
  "/alertas": { fazenda: true },
  "/notificacoes": { fazenda: true },
  "/analisar-maquina": { fazenda: true, periodo: true },
  "/analisar-trabalho": { fazenda: true, periodo: true },
};
const trig = "h-9 gap-1.5 md:h-8 rounded-full border-white/25 bg-white/10 px-3 text-xs text-secondary-foreground shadow-none hover:bg-white/20 [&_svg]:text-secondary-foreground/80";

export function AppHeader() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const f = useFiltros();
  const daTela = USO[Object.keys(USO).find((k) => path.startsWith(k)) ?? ""] ?? {};
  const uso = f.limitado ? { ...daTela, safra: false } : daTela; // a fazenda vê sempre a safra atual

  const { ate: ult, parado } = useEstadoDado();
  const deHoje = ult ? format(ult, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd") : false;

  return (
    <header className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1.5 bg-secondary px-3 py-2 text-secondary-foreground">
      <SidebarTrigger className="size-9 text-secondary-foreground hover:bg-white/15 hover:text-secondary-foreground" />
      <BrandMark branca altura="h-9" className="md:hidden" />
      {user?.demo && <Badge className="bg-accent text-accent-foreground hover:bg-accent">Demonstração</Badge>}
      {(uso.safra || uso.fazenda || uso.periodo) && (
      <div className="order-last flex w-full items-center gap-2 overflow-x-auto pb-0.5 md:order-none md:w-auto md:overflow-visible md:pb-0 [&>*]:shrink-0">
      {uso.safra && (
        <Select value={f.safra} onValueChange={(v) => f.set({ safra: v })}>
          <SelectTrigger className={`${trig} w-auto`}><SelectValue /></SelectTrigger>
          <SelectContent>{SAFRAS.map((s) => <SelectItem key={s} value={s}>Safra {s}</SelectItem>)}</SelectContent>
        </Select>
      )}
      {uso.fazenda && f.fazendas.length === 1 && <span className="inline-flex h-9 items-center rounded-full border border-white/25 bg-white/10 px-3 text-xs font-medium md:h-8">Fazenda {f.fazendas[0]!.nome}</span>}
      {uso.fazenda && f.fazendas.length > 1 && (
        <Select value={f.fazenda || "todas"} onValueChange={(v) => f.set({ fazenda: v === "todas" ? "" : v })}>
          <SelectTrigger className={`${trig} w-auto`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">{f.limitado ? "Minhas fazendas" : "Todas as fazendas"}</SelectItem>
            {f.fazendas.map((x) => <SelectItem key={x.codigo} value={x.codigo}>{x.nome}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {uso.periodo && (
        <>
          <Select value={f.periodo} onValueChange={(v) => f.set({ periodo: v as Periodo })}>
            <SelectTrigger className={`${trig} w-auto`}><CalendarDays className="size-3.5" /><SelectValue /></SelectTrigger>
            <SelectContent>{PERIODOS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
          {f.periodo === "custom" && (
            <span className="flex items-center gap-1 text-xs">
              <input type="date" value={f.de} onChange={(e) => f.set({ de: e.target.value })} className="h-9 rounded-full border border-white/25 bg-white/10 px-2 text-xs [color-scheme:dark] md:h-8" />
              <span>a</span>
              <input type="date" value={f.ate} onChange={(e) => f.set({ ate: e.target.value })} className="h-9 rounded-full border border-white/25 bg-white/10 px-2 text-xs [color-scheme:dark] md:h-8" />
            </span>
          )}
        </>
      )}
      </div>
      )}
      <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-3">
        {ult && (
          <span className="flex items-center gap-1.5 whitespace-nowrap text-xs opacity-90" style={parado ? { color: "#F2D08A", fontWeight: 600 } : undefined} title="Hora do último dado de máquina recebido da John Deere">
            <RefreshCw className="size-3.5" /><span className="md:hidden lg:inline">Dados até</span> {format(ult, deHoje ? "HH:mm" : "dd/MM HH:mm")}
          </span>
        )}
        <Sino />
        <div className="hidden min-w-0 text-right leading-tight sm:block">
          <div className="truncate text-sm font-medium">{user?.email}</div>
          {user && <div className="text-xs opacity-80">{user.fazendas ? "Fazenda" : roleLabel[user.role]}</div>}
        </div>
        <Button variant="ghost" size="icon" aria-label="Sair" className="size-9 text-secondary-foreground hover:bg-white/15 hover:text-secondary-foreground"
          onClick={async () => { await signOut(); void navigate({ to: "/login" }); }}>
          <LogOut className="size-4" />
        </Button>
      </div>
    </header>
  );
}
