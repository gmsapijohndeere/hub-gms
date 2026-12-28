import { lerGuardado } from "@/lib/guardado";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { format, subDays } from "date-fns";
import { useAuth } from "@/hooks/use-auth";

/** Filtros globais do VAR (barra superior): safra, fazenda e período. Ficam salvos no navegador. */
export type Periodo = "hoje" | "7d" | "14d" | "30d" | "safra" | "custom";

export const SAFRAS = ["26/27", "25/26"] as const;

/** Janela de uma safra: de 01/09 do primeiro ano a 31/08 do ano seguinte (ex.: "25/26" = 01/09/2025 a 31/08/2026). `fim` não passa de hoje. */
export function janelaSafra(safra: string, hoje = new Date()): { ini: string; fim: string; fimSafra: string } {
  const aa = 2000 + Number(safra.slice(0, 2));
  const fimSafra = `${aa + 1}-08-31`;
  const h = format(hoje, "yyyy-MM-dd");
  return { ini: `${aa}-09-01`, fim: h < fimSafra ? h : fimSafra, fimSafra };
}
export const FAZENDAS: { codigo: string; nome: string }[] = [
  { codigo: "AL", nome: "Aliança" }, { codigo: "CR", nome: "Cristalina" }, { codigo: "MJ", nome: "Maria José" },
  { codigo: "SM", nome: "Santa Maria" }, { codigo: "UI", nome: "Uirapuru" }, { codigo: "VS", nome: "Vale do Sol" },
];
export const nomeFazenda = (c: string) => (c ? FAZENDAS.find((x) => x.codigo === c)?.nome ?? c : "Sem fazenda");
export const PERIODOS: { value: Periodo; label: string }[] = [
  { value: "hoje", label: "Hoje" }, { value: "7d", label: "Últimos 7 dias" }, { value: "14d", label: "Últimos 14 dias" },
  { value: "30d", label: "Últimos 30 dias" }, { value: "safra", label: "Safra inteira (01/09 a 31/08)" }, { value: "custom", label: "Personalizado" },
];

interface Estado { safra: string; fazenda: string; periodo: Periodo; de: string; ate: string }
interface Ctx extends Estado {
  ini: string; fim: string; set: (p: Partial<Estado>) => void; rotuloPeriodo: string;
  /** fazendas que a pessoa pode ver (todas, ou só as dela) */ fazendas: { codigo: string; nome: string }[];
  /** acesso limitado a algumas fazendas */ limitado: boolean;
  /** "Vale do Sol", "todas as fazendas" ou "suas fazendas" */ rotuloFazenda: string;
}

/** Fazendas visíveis e a escolhida: quem tem uma só fica sempre nela; escolha guardada de outro acesso não vale. */
export function aplicarAcesso(permitidas: string[] | null | undefined, escolhida: string): { fazendas: { codigo: string; nome: string }[]; fazenda: string } {
  if (!permitidas) return { fazendas: FAZENDAS, fazenda: escolhida };
  const fazendas = FAZENDAS.filter((x) => permitidas.includes(x.codigo));
  return { fazendas, fazenda: fazendas.length === 1 ? fazendas[0]!.codigo : fazendas.some((x) => x.codigo === escolhida) ? escolhida : "" };
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const CHAVE = "var-gms:filtros:v1";
const padrao = (): Estado => ({ safra: SAFRAS[0], fazenda: "", periodo: "7d", de: ymd(subDays(new Date(), 6)), ate: ymd(new Date()) });
const F = createContext<Ctx | null>(null);

export function FiltrosProvider({ children }: { children: ReactNode }) {
  const [e, setE] = useState<Estado>(padrao);
  const permitidas = useAuth().user?.fazendas ?? null;
  useEffect(() => {
    try { const raw = lerGuardado(CHAVE); if (raw) setE({ ...padrao(), ...(JSON.parse(raw) as Partial<Estado>) }); } catch { /* sem armazenamento */ }
  }, []);
  const set = (p: Partial<Estado>) => setE((a) => { const n = { ...a, ...p }; try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* ignora */ } return n; });
  const v = useMemo<Ctx>(() => {
    const hoje = new Date();
    const safra = permitidas ? SAFRAS[0] : e.safra; // quem só vê a própria fazenda não escolhe safra
    let ini = e.de, fim = e.ate;
    if (e.periodo === "hoje") { ini = fim = ymd(hoje); }
    else if (e.periodo === "7d") { ini = ymd(subDays(hoje, 6)); fim = ymd(hoje); }
    else if (e.periodo === "14d") { ini = ymd(subDays(hoje, 13)); fim = ymd(hoje); }
    else if (e.periodo === "30d") { ini = ymd(subDays(hoje, 29)); fim = ymd(hoje); }
    else if (e.periodo === "safra") { const j = janelaSafra(safra, hoje); ini = j.ini; fim = j.fim; }
    const dm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
    const { fazendas, fazenda } = aplicarAcesso(permitidas, e.fazenda);
    return { ...e, safra, fazenda, fazendas, limitado: permitidas != null, rotuloFazenda: fazenda ? nomeFazenda(fazenda) : permitidas ? "suas fazendas" : "todas as fazendas", ini, fim, set, rotuloPeriodo: ini === fim ? dm(ini) : `${dm(ini)} a ${dm(fim)}` };
  }, [e, permitidas]);
  return <F.Provider value={v}>{children}</F.Provider>;
}

export function useFiltros(): Ctx {
  const c = useContext(F);
  if (!c) throw new Error("useFiltros fora do FiltrosProvider");
  return c;
}
