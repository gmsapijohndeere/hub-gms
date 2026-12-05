import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { criarTalhao } from "@/lib/cadastros";

const FAZ = [["AL", "Aliança"], ["CR", "Cristalina"], ["MJ", "Maria José"], ["SM", "Santa Maria"], ["UI", "Uirapuru"], ["VS", "Vale do Sol"]];

export function NovoTalhao() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [fazenda, setFazenda] = useState("");
  const [codigo, setCodigo] = useState("");
  const [area, setArea] = useState("");
  const [obs, setObs] = useState("");
  const m = useMutation({
    mutationFn: () => criarTalhao(fazenda, codigo, Number(area.replace(",", ".")), obs),
    onSuccess: () => {
      setCodigo(""); setArea(""); setObs(""); setAberto(false);
      void qc.invalidateQueries({ queryKey: ["talhoes"] });
    },
  });
  const ok = !!fazenda && !!codigo.trim() && Number(area.replace(",", ".")) > 0;
  return (
    <div className="mb-4">
      {!aberto ? (
        <button onClick={() => setAberto(true)} className="rounded px-3 py-2 text-sm" style={{ background: "#3E5923", color: "#F1F0E7" }}>+ Novo talhão</button>
      ) : (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border p-4 text-sm">
          <b className="w-full">Novo talhão</b>
          <label className="flex flex-col">Fazenda
            <select value={fazenda} onChange={(e) => setFazenda(e.target.value)} className="rounded border px-2 py-1">
              <option value="">Selecione…</option>
              {FAZ.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}
            </select>
          </label>
          <label className="flex flex-col">Código do talhão<input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: AL 20" className="w-32 rounded border px-2 py-1" /></label>
          <label className="flex flex-col">Área real (ha)<input inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} className="w-28 rounded border px-2 py-1" /></label>
          <label className="flex flex-col">Observação<input value={obs} onChange={(e) => setObs(e.target.value)} className="w-56 rounded border px-2 py-1" /></label>
          <button disabled={!ok || m.isPending} onClick={() => m.mutate()} className="rounded px-3 py-2" style={{ background: "#3E5923", color: "#F1F0E7", opacity: ok ? 1 : 0.5 }}>Salvar talhão</button>
          <button onClick={() => setAberto(false)} className="rounded border px-3 py-2">Cancelar</button>
          <p className="w-full text-xs text-muted-foreground">Use o mesmo código que aparece no Operations Center, para o talhão casar com as operações da John Deere.</p>
          {m.error && <p className="w-full text-red-600">Erro ao salvar: {(m.error as Error).message}</p>}
        </div>
      )}
    </div>
  );
}
