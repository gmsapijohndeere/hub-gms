import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Search } from "lucide-react";
import { ordenarMaquinas } from "@/lib/ajustes";
import { listMaquinas } from "@/lib/maquina";
import { useTerceiras } from "@/lib/terceiras";
import { cn } from "@/lib/utils";
import { Selo } from "./comum";

const TIPO: Record<string, string> = {
  COLHEDORA: "Colheitadeira", COLHEDORA_ALGODAO: "Colhedora de algodão", PULVERIZADOR: "Pulverizador", DISTRIBUIDOR: "Distribuidor", TRATOR: "Trator", PLANTADEIRA: "Plantadeira", VEICULO: "Caminhão / veículo",
};
const LIMITE = 40;

/** Máquinas do cadastro (GMS e terceiros). Compartilhado entre os formulários para achar nome e saber se a série existe. */
export function useMaquinasCadastro() {
  const q = useQuery({ queryKey: ["maquinas"], queryFn: listMaquinas, staleTime: 5 * 60_000, retry: false });
  const porSerial = useMemo(() => new Map((q.data ?? []).map((m) => [m.serial, m])), [q.data]);
  return { lista: q.data ?? [], porSerial, carregando: q.isLoading, erro: q.error as Error | null };
}

/** Escolha de máquina com busca, aberta dentro do próprio formulário (funciona igual no celular). As do tipo certo e da fazenda aparecem primeiro. */
export function CampoMaquina({ id, valor, onChange, rotuloVazio, nomeLivre = "", atividade, fazenda, cultura }: {
  id: string; valor: string; onChange: (serial: string) => void; rotuloVazio: string; nomeLivre?: string; atividade: string; fazenda: string; cultura: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const { lista, porSerial, carregando, erro } = useMaquinasCadastro();
  const terceiras = useTerceiras();
  const achadas = useMemo(() => ordenarMaquinas(lista, atividade, fazenda, cultura, busca, (s) => terceiras.porSerial.get(s)?.emUso ?? true), [lista, atividade, fazenda, cultura, busca, terceiras.porSerial]);
  const atual = valor ? porSerial.get(valor)?.nome ?? valor : nomeLivre || rotuloVazio;
  const escolher = (s: string) => { onChange(s); setAberto(false); setBusca(""); };

  return (
    <div>
      <button id={id} type="button" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-base outline-none focus:ring-2 focus:ring-ring md:text-sm">
        <span className={cn("flex min-w-0 items-center gap-2", !valor && !nomeLivre && "text-muted-foreground")}><span className="truncate">{atual}</span>{valor && terceiras.ehTerceira({ serial: valor }) && <Selo>Terceiro</Selo>}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="mt-1.5 rounded-md border bg-card shadow-sm">
          <div className="relative border-b">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, modelo ou série" aria-label="Buscar máquina"
              className="h-10 w-full rounded-t-md bg-transparent pl-9 pr-3 text-base outline-none md:text-sm" />
          </div>
          <ul className="max-h-64 overflow-y-auto overscroll-contain py-1">
            {!busca && <Item ativo={!valor && !nomeLivre} onClick={() => escolher("")}><span className="italic text-muted-foreground">{rotuloVazio}</span></Item>}
            {achadas.slice(0, LIMITE).map((m) => (
              <Item key={m.serial} ativo={m.serial === valor} onClick={() => escolher(m.serial)}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5"><span className="truncate font-medium">{m.nome}</span>{terceiras.ehTerceira({ serial: m.serial }) && <Selo>Terceiro</Selo>}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[TIPO[m.tipo], m.modelo, m.fazenda].filter(Boolean).join(" · ")}</span>
                </span>
              </Item>
            ))}
            {carregando && <li className="px-3 py-3 text-sm text-muted-foreground">Carregando máquinas…</li>}
            {erro && <li className="px-3 py-3 text-sm text-destructive">Não foi possível carregar as máquinas: {erro.message}</li>}
            {!carregando && !erro && achadas.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhuma máquina com esse nome.</li>}
            {achadas.length > LIMITE && <li className="px-3 py-2 text-xs text-muted-foreground">Mostrando {LIMITE} de {achadas.length}. Digite para achar as outras.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function Item({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={cn("flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted", ativo && "bg-primary/15")}>
        <Check className={cn("size-4 shrink-0 text-secondary", !ativo && "invisible")} />{children}
      </button>
    </li>
  );
}
