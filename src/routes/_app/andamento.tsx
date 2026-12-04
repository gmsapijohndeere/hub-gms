import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/layout/empty-state";

export const Route = createFileRoute("/_app/andamento")({
  head: () => ({
    meta: [
      { title: "Andamento da Atividade — HUB GMS" },
      { name: "description", content: "Andamento da Atividade no HUB GMS." },
      { property: "og:title", content: "Andamento da Atividade — HUB GMS" },
      { property: "og:description", content: "Andamento da Atividade no HUB GMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <EmptyState title="Andamento da Atividade" />,
});
