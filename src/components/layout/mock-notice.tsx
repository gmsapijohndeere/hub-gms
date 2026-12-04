import { usingMockData } from "@/lib/api";
export function MockNotice() {
  if (!usingMockData()) return null;
  return (
    <div className="mb-4 rounded-md border border-accent bg-accent/20 px-3 py-2 text-sm text-earth">
      <strong>Dados de exemplo.</strong> Os valores abaixo são fictícios até a conexão com o banco de dados.
    </div>
  );
}
