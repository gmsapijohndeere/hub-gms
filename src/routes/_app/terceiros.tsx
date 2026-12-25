import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/layout/page-header";

export const Route = createFileRoute("/_app/terceiros")({
  head: () => ({ meta: [{ title: "GMS × Terceiros — HUB GMS" }, { name: "description", content: "Colheita da frota GMS e dos terceiros, lado a lado." }] }),
  component: Terceiros,
});

function Terceiros() {
  return <PageHeader grupo="Analisar" title="GMS × Terceiros" description="Colheita da frota GMS e dos terceiros, lado a lado" />;
}
