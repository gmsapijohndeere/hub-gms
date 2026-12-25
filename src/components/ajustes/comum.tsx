import { useEffect, useState, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { MOTIVOS, type TomSituacao } from "@/lib/ajustes";
import { cn } from "@/lib/utils";

/** Dia de hoje no fuso da fazenda (o banco confere o lançamento com o mesmo fuso). */
export const hojeCuiaba = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Cuiaba" });
export const somaDiasIso = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
export const brDia = (d: string) => (d ? d.split("-").reverse().join("/") : "—");
export const quandoPt = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
/** "evandro.silva@gms.com.br" → "evandro.silva"; textos que não são e-mail ficam como estão. */
export const quemPt = (t: string) => (/^[^\s@]+@[^\s@]+$/.test(t) ? t.split("@")[0]! : t);

export const COR_TOM: Record<TomSituacao, string> = { ok: "#5DB534", voltou: "#3E5923", fora: "#8A8A7D", manual: "#E1B75A", trocado: "#2E8E9E" };

export function Selo({ children, tom = "terceiro", titulo }: { children: ReactNode; tom?: "terceiro" | "manual" | "seletiva"; titulo?: string }) {
  const cor = { terceiro: "border-[#6D4B16]/40 bg-[#6D4B16]/10 text-[#6D4B16]", manual: "border-accent bg-accent/40 text-accent-foreground", seletiva: "border-[#2E8E9E]/40 bg-[#2E8E9E]/10 text-[#1F6672]" }[tom];
  return <span title={titulo} className={cn("inline-block whitespace-nowrap rounded border px-1 text-[10px] font-semibold leading-4", cor)}>{children}</span>;
}

/** Opções em botões, boas para o toque: atividade, período, motivo. */
export function Pilulas<T extends string>({ opcoes, valor, onChange, rotulo, className }: { opcoes: { id: T; nome: string }[]; valor: T | ""; onChange: (v: T) => void; rotulo: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className={cn("flex flex-wrap gap-2", className)}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === valor} onClick={() => onChange(o.id)}
          className={cn("min-h-10 rounded-full border px-3.5 text-sm transition-colors md:min-h-9", o.id === valor ? "border-secondary bg-secondary font-semibold text-secondary-foreground" : "bg-card text-foreground hover:bg-muted")}>
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export function Campo({ rotulo, erro, dica, htmlFor, children, className }: { rotulo: string; erro?: string | undefined; dica?: ReactNode; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label {...(htmlFor ? { htmlFor } : {})}>{rotulo}</Label>
      {children}
      {erro ? <p className="text-xs font-medium text-destructive">{erro}</p> : dica ? <p className="text-xs text-muted-foreground">{dica}</p> : null}
    </div>
  );
}

/** Motivo do ajuste. Em "Outro" a pessoa escreve, e o texto escrito é o que aparece na lista. */
export function CampoMotivo({ onChange, erro }: { onChange: (motivo: string) => void; erro?: string | undefined }) {
  const [escolhido, setEscolhido] = useState<string>("");
  const [outro, setOutro] = useState("");
  useEffect(() => { onChange(escolhido === "Outro" ? outro.trim() : escolhido); }, [escolhido, outro]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Campo rotulo="Por que não deve contar?" erro={erro}>
      <Pilulas rotulo="Motivo" valor={escolhido} onChange={setEscolhido} opcoes={MOTIVOS.map((m) => ({ id: m as string, nome: m }))} />
      {escolhido === "Outro" && (
        <input autoFocus value={outro} onChange={(e) => setOutro(e.target.value)} maxLength={80} placeholder="Escreva o motivo" aria-label="Escreva o motivo"
          className="mt-2 h-10 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm" />
      )}
    </Campo>
  );
}

/** Botão que pede um segundo toque antes de agir (no lugar da janela de confirmação do navegador). */
export function BotaoConfirma({ children, confirmar, onConfirmar, disabled, className }: { children: ReactNode; confirmar: ReactNode; onConfirmar: () => void; disabled?: boolean; className?: string }) {
  const [armado, setArmado] = useState(false);
  useEffect(() => { if (!armado) return; const t = setTimeout(() => setArmado(false), 5000); return () => clearTimeout(t); }, [armado]);
  return (
    <button type="button" disabled={disabled} onClick={() => { if (armado) { setArmado(false); onConfirmar(); } else setArmado(true); }}
      className={cn("inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors disabled:opacity-50 md:min-h-8",
        armado ? "border-destructive bg-destructive text-destructive-foreground" : "bg-card hover:bg-muted", className)}>
      {armado ? confirmar : children}
    </button>
  );
}
