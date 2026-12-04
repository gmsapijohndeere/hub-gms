import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import type { Talhao } from "@/lib/types";

const ha = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

interface Props {
  talhoes: Talhao[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

export function TalhaoPicker({ talhoes, selected, onChange }: Props) {
  const total = talhoes.filter((t) => selected.includes(t.id)).reduce((s, t) => s + t.areaRealHa, 0);
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const all = talhoes.length > 0 && selected.length === talhoes.length;

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2 text-sm">
        <span>
          <strong>{selected.length}</strong> selecionados · <strong>{ha.format(total)} ha</strong>
        </span>
        <Button variant="ghost" size="sm" onClick={() => onChange(all ? [] : talhoes.map((t) => t.id))}>
          {all ? "Limpar" : "Selecionar todos"}
        </Button>
      </div>
      <div className="grid max-h-72 gap-1 overflow-y-auto p-2 sm:grid-cols-2 lg:grid-cols-3">
        {talhoes.map((t) => (
          <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
            <Checkbox checked={selected.includes(t.id)} onCheckedChange={() => toggle(t.id)} />
            <span className="min-w-0 flex-1 truncate font-medium">{t.codigo}</span>
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{ha.format(t.areaRealHa)} ha</span>
          </label>
        ))}
        {talhoes.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhum talhão ativo nesta fazenda.</p>}
      </div>
    </div>
  );
}
