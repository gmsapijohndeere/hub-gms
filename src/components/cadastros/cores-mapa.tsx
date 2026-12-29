import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CORES_PADRAO, getCoresStatus, setCoresStatus, type CoresStatus } from "@/lib/plantio";
import { useAuth } from "@/hooks/use-auth";

const CAMPOS: { k: "sem" | "falta" | "plantando" | "finalizado"; nome: string; dica: string }[] = [
  { k: "sem", nome: "Sem plantio", dica: "Talhão que não tem essa cultura no planejamento" },
  { k: "falta", nome: "Falta plantar", dica: "Planejado, ainda sem máquina" },
  { k: "plantando", nome: "Plantando", dica: "Plantio começou e ainda não chegou a 98%" },
  { k: "finalizado", nome: "Finalizado", dica: "Plantio concluído (usado quando não colorir pela variedade)" },
];

const CAMPOS_COLHEITA: typeof CAMPOS = [
  { k: "sem", nome: "Sem a cultura", dica: "Talhão que não tem essa cultura na safra" },
  { k: "falta", nome: "A colher", dica: "Plantado, ainda sem colheitadeira" },
  { k: "plantando", nome: "Em colheita", dica: "Colheita começou e ainda não chegou a 95%" },
  { k: "finalizado", nome: "Colhido", dica: "Colheita concluída (usado quando não colorir pela variedade)" },
];

/** Cores do mapa por situação do talhão. Salvas para todos os usuários; só editor/admin altera. */
export function CoresMapa({ onPreview, colheita = false }: { onPreview?: (c: CoresStatus) => void; colheita?: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const podeEditar = user?.role === "admin" || user?.role === "editor";
  const q = useQuery({ queryKey: ["cores-status"], queryFn: getCoresStatus, staleTime: 60_000 });
  const [d, setD] = useState<CoresStatus>(CORES_PADRAO);
  const [sujo, setSujo] = useState(false);
  useEffect(() => { if (q.data && !sujo) setD(q.data); }, [q.data, sujo]);
  const campos = colheita ? CAMPOS_COLHEITA : CAMPOS;
  const muda = (p: Partial<CoresStatus>) => { const n = { ...d, ...p }; setD(n); setSujo(true); onPreview?.(n); };
  const salvar = useMutation({
    mutationFn: () => setCoresStatus(d),
    onSuccess: () => { setSujo(false); void qc.invalidateQueries({ queryKey: ["cores-status"] }); },
  });
  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <p className="text-muted-foreground">Cores usadas nos mapas dos relatórios de plantio e de colheita. As cores de cada variedade ficam em <b>Cadastros › Variedades</b>.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {campos.map((c) => (
          <label key={c.k} className="flex items-center gap-3 rounded border p-2">
            <input type="color" value={d[c.k]} disabled={!podeEditar} onChange={(e) => muda({ [c.k]: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded border" />
            <span><b>{c.nome}</b><br /><span className="text-xs text-muted-foreground">{c.dica}</span></span>
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={d.finalizadoPorVariedade} disabled={!podeEditar} onChange={(e) => muda({ finalizadoPorVariedade: e.target.checked })} />
        Talhões {colheita ? "colhidos" : "finalizados"} com a cor da variedade plantada (listrado quando há duas)
      </label>
      {podeEditar ? (
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={!sujo || salvar.isPending} onClick={() => salvar.mutate()} className="rounded px-3 py-1.5" style={{ background: "#3E5923", color: "#F1F0E7", opacity: sujo ? 1 : 0.5 }}>Salvar cores</button>
          <button onClick={() => muda({ ...CORES_PADRAO })} className="rounded border px-3 py-1.5">Restaurar padrão</button>
          {sujo && <span className="text-xs text-muted-foreground">Alterações ainda não salvas</span>}
          {salvar.isSuccess && !sujo && <span className="text-xs" style={{ color: "#3E5923" }}>Salvo.</span>}
        </div>
      ) : <p className="text-xs text-muted-foreground">Somente editores podem alterar as cores.</p>}
      {salvar.error && <p className="text-red-600">As cores não foram salvas. Tente de novo.</p>}
    </div>
  );
}
