import type { Conexao } from "@/lib/terceiras";
import { COR_NIVEL, NOME_NIVEL, type NivelUso, type SituacaoFonte } from "@/lib/uso";

const num = (v: number, d: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: d });

/** Quantidade medida em texto curto: 102,9 MB · 1,2 GB · 850 chamadas · 12,4 mil chamadas. */
export function fmtUso(valor: number, unidade: string): string {
  if (unidade === "MB") return valor >= 1000 ? `${num(valor / 1000, 2)} GB` : `${num(valor, valor < 100 ? 1 : 0)} MB`;
  const texto = valor >= 1_000_000 ? `${num(valor / 1_000_000, 1)} mi` : valor >= 10_000 ? `${num(valor / 1000, 1)} mil` : num(valor, 0);
  return `${texto} ${unidade}`.trim();
}

/** Marcas do eixo em números redondos, de 0 até cobrir `max`. */
export function marcasEixo(max: number, partes = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const bruto = max / partes, p = 10 ** Math.floor(Math.log10(bruto));
  const passo = ([1, 2, 2.5, 5, 10].find((k) => k * p >= bruto) ?? 10) * p;
  return Array.from({ length: Math.ceil(max / passo) + 1 }, (_, i) => i * passo);
}

/** Há quanto tempo, em texto curto: agora · há 12 min · há 5 h · há 3 dias. */
export function haTempo(iso: string, agora = Date.now()): string {
  if (!iso) return "nunca";
  const min = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 60_000));
  if (min < 2) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}
export const dataHora = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "—");

function Chip({ texto, cor }: { texto: string; cor: string }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold text-foreground" style={{ background: `${cor}2E` }}><i className="size-2 rounded-full" style={{ background: cor }} />{texto}</span>;
}
export const ChipNivel = ({ nivel }: { nivel: NivelUso }) => <Chip texto={NOME_NIVEL[nivel]} cor={COR_NIVEL[nivel]} />;

const FONTE: Record<SituacaoFonte, [string, string]> = { OK: ["Em dia", "#5DB534"], ATRASADO: ["Atrasado", "#E1B75A"], PARADO: ["Parado", "#C23B22"] };
export const ChipFonte = ({ situacao }: { situacao: SituacaoFonte }) => <Chip texto={FONTE[situacao][0]} cor={FONTE[situacao][1]} />;

const CONEXAO: Record<Conexao, [string, string]> = { CONECTADA: ["Conectada", "#5DB534"], PENDENTE: ["Aguardando liberação", "#E1B75A"], SEM_ACESSO: ["Sem acesso", "#C23B22"] };
export const ChipConexao = ({ conexao }: { conexao: Conexao }) => <Chip texto={CONEXAO[conexao][0]} cor={CONEXAO[conexao][1]} />;

/** O que falta para as máquinas de um parceiro entrarem sozinhas no VAR. */
export function orientacaoConexao(conexao: Conexao): string | null {
  if (conexao === "CONECTADA") return null;
  if (conexao === "SEM_ACESSO") return "O VAR achou a organização, mas ela não libera as máquinas. Em connections.deere.com, entre com gmsapijohndeere@gmail.com e marque essa organização com permissão de ver equipamentos.";
  return "Falta liberar a organização do parceiro: em connections.deere.com, entre com gmsapijohndeere@gmail.com e marque a organização dele. Depois disso o VAR encontra as máquinas sozinho.";
}
