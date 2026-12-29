import { esperaRepetir } from "@/lib/fila";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  // Quem manda buscar de novo é o pulso (src/lib/pulso.ts), só quando o dado mudou no banco. Trocar de aba ou de tela não baixa tudo outra vez.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30 * 60_000, gcTime: 60 * 60_000, refetchOnWindowFocus: false, retry: 2, retryDelay: (n) => esperaRepetir(n) } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
