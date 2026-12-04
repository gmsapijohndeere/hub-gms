import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/components/layout/empty-state";

export const Route = createFileRoute("/_app/analisar-trabalho")({
  head: () => ({
    meta: [
      { title: "Analisar Trabalho — HUB GMS" },
      { name: "description", content: "Analisar Trabalho no HUB GMS." },
      { property: "og:title", content: "Analisar Trabalho — HUB GMS" },
      { property: "og:description", content: "Analisar Trabalho no HUB GMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <EmptyState title="Analisar Trabalho" />,
});
