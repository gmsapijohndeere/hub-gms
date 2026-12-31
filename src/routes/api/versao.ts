import { createFileRoute } from "@tanstack/react-router";
import { PUBLICACAO } from "@/lib/atualizacao";

/** Qual publicação o servidor está entregando (ver lib/atualizacao). */
export const Route = createFileRoute("/api/versao")({
  server: {
    handlers: {
      GET: () => new Response(JSON.stringify({ publicacao: PUBLICACAO }), { headers: { "content-type": "application/json", "cache-control": "no-store" } }),
    },
  },
});
