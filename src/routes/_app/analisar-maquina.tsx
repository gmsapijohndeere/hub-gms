import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/layout/empty-state";

export const Route = createFileRoute("/_app/analisar-maquina")({
  head: () => ({
    meta: [
      { title: "Analisar Máquina — HUB GMS" },
      { name: "description", content: "Analisar Máquina no HUB GMS." },
      { property: "og:title", content: "Analisar Máquina — HUB GMS" },
      { property: "og:description", content: "Analisar Máquina no HUB GMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <EmptyState title="Analisar Máquina" />,
});
