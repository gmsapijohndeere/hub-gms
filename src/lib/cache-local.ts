/** Guarda no navegador (IndexedDB) respostas grandes que quase nunca mudam, como o desenho dos talhões. A versão vem do banco: mudou lá, baixa de novo. */
const BANCO = "hubgms", LOJA = "cache";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error ?? new Error("cache indisponível"));
  });
}
async function comLoja<T>(modo: IDBTransactionMode, fn: (l: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, erro) => {
      const r = fn(db.transaction(LOJA, modo).objectStore(LOJA));
      r.onsuccess = () => ok(r.result as T);
      r.onerror = () => erro(r.error ?? new Error("cache indisponível"));
    });
  } finally { db.close(); }
}

/** Quem só vê algumas fazendas guarda as respostas à parte das de quem vê todas. */
let escopo = "";
export function definirEscopoCache(fazendas: string[] | null): void { escopo = fazendas ? `@${[...fazendas].sort().join("+")}` : ""; }
/** Ao sair do VAR, nada fica guardado no navegador. */
export async function limparCache(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try { await comLoja("readwrite", (l) => l.clear()); } catch { /* sem cache para limpar */ }
}

export async function comCache<T>(chave: string, versao: string | null, buscar: () => Promise<T>): Promise<T> {
  if (!versao || typeof indexedDB === "undefined") return buscar();
  chave += escopo;
  try {
    const g = await comLoja<{ v: string; d: T } | undefined>("readonly", (l) => l.get(chave));
    if (g?.v === versao) return g.d;
  } catch { return buscar(); }
  const d = await buscar();
  try { await comLoja("readwrite", (l) => l.put({ v: versao, d }, chave)); } catch { /* sem espaço: segue sem guardar */ }
  return d;
}
