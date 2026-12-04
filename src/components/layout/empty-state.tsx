import { Sprout } from "lucide-react";
import { PageHeader } from "./page-header";
export function EmptyState({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <div className="grid place-items-center rounded-xl border border-dashed bg-card px-6 py-20 text-center">
        <Sprout className="mb-3 size-10 text-primary" />
        <p className="font-semibold">Em construção</p>
        <p className="max-w-sm text-sm text-muted-foreground">Esta tela será liberada quando os dados estiverem conectados.</p>
      </div>
    </div>
  );
}
