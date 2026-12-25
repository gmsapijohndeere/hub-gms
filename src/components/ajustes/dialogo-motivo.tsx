import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { haPt, somaHa, type LinhaAjuste } from "@/lib/ajustes";
import { Campo, CampoMotivo } from "./comum";

/** Pergunta o motivo antes de tirar uma ou várias linhas da conta. `linhas` vazio = fechado. */
export function DialogoMotivo({ linhas, salvando, erro, onConfirmar, onFechar }: { linhas: LinhaAjuste[]; salvando: boolean; erro: string; onConfirmar: (motivo: string, observacao: string) => void; onFechar: () => void }) {
  return (
    <Dialog open={linhas.length > 0} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        {linhas.length > 0 && <Corpo linhas={linhas} salvando={salvando} erro={erro} onConfirmar={onConfirmar} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  );
}

function Corpo({ linhas, salvando, erro, onConfirmar, onFechar }: { linhas: LinhaAjuste[]; salvando: boolean; erro: string; onConfirmar: (motivo: string, observacao: string) => void; onFechar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [tentou, setTentou] = useState(false);
  const uma = linhas.length === 1 ? linhas[0]! : null;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setTentou(true); if (motivo) onConfirmar(motivo, obs.trim()); }}>
      <DialogHeader className="pr-6 text-left">
        <DialogTitle className="text-secondary">{uma ? "Não contar esta linha" : `Não contar ${linhas.length} linhas`}</DialogTitle>
        <DialogDescription>
          {uma ? `${uma.talhao || "Sem talhão"} · ${uma.maquina || "máquina sem nome"} · ${haPt(uma.ha)} ha saem dos relatórios e do Hub.` : `${haPt(somaHa(linhas))} ha saem dos relatórios e do Hub.`} Dá para voltar quando quiser.
        </DialogDescription>
      </DialogHeader>
      <CampoMotivo onChange={setMotivo} erro={tentou && !motivo ? "Escolha o motivo." : undefined} />
      <Campo rotulo="Observação (opcional)" htmlFor="dm-obs"><Input id="dm-obs" value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} className="h-10 bg-card" /></Campo>
      {erro && <p className="text-sm font-medium text-destructive">Não foi possível salvar: {erro}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" variant="secondary" className="h-11 flex-1 sm:h-10" disabled={salvando}>{salvando ? "Salvando…" : "Não contar"}</Button>
      </div>
    </form>
  );
}
