import { lerGuardado } from "@/lib/guardado";
import { getSupabase } from "./supabase";

/** Notificações neste aparelho: permissão do navegador, atalho na tela de início e o endereço que o VAR usa para avisar. */
export type EstadoAparelho = "sem-suporte" | "instalar" | "bloqueado" | "desligado" | "ligado";
const LIGADO = "var-gms:notif:v1";

const nav = () => window.navigator as Navigator & { standalone?: boolean };
export const ehIphone = () => /iPhone|iPad|iPod/.test(nav().userAgent) || (nav().platform === "MacIntel" && nav().maxTouchPoints > 1);
export const comoAplicativo = () => window.matchMedia("(display-mode: standalone)").matches || nav().standalone === true;
const temPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Android e computador avisam quando dá para instalar; o pedido só pode ser mostrado num toque. */
interface PedidoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let pedido: PedidoInstalar | null = null;
const ouvintes = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); pedido = e as PedidoInstalar; ouvintes.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { pedido = null; ouvintes.forEach((f) => f()); });
}
export const podeInstalar = () => pedido !== null;
export const aoMudarInstalacao = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export async function instalar(): Promise<boolean> {
  if (!pedido) return false;
  const p = pedido; pedido = null;
  await p.prompt();
  const ok = (await p.userChoice).outcome === "accepted";
  ouvintes.forEach((f) => f());
  return ok;
}

async function assinatura(): Promise<PushSubscription | null> {
  const r = await navigator.serviceWorker.getRegistration("/");
  return (await r?.pushManager.getSubscription()) ?? null;
}
/** `finais`: aparelhos que o banco conhece desta pessoa. */
export async function estadoAparelho(finais: string[]): Promise<EstadoAparelho> {
  if (ehIphone() && !comoAplicativo()) return "instalar"; // o iPhone só libera notificação para o atalho da tela de início
  if (!temPush()) return "sem-suporte";
  if (Notification.permission === "denied") return "bloqueado";
  const a = await assinatura();
  return a && Notification.permission === "granted" && finais.includes(a.endpoint.slice(-12)) ? "ligado" : "desligado";
}

export function nomeAparelho(): string {
  const ua = nav().userAgent;
  const so = /iPad/.test(ua) || (nav().platform === "MacIntel" && nav().maxTouchPoints > 1) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Computador";
  const web = /Edg/.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : "Safari";
  return so === "iPhone" || so === "iPad" ? so : `${so} · ${web}`;
}
const bytes = (b64: string) => { const t = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "=")); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };
const mesmaChave = (a: PushSubscription, chave: string) => {
  const k = a.options.applicationServerKey; if (!k) return true;
  const x = new Uint8Array(k), y = bytes(chave); return x.length === y.length && x.every((v, i) => v === y[i]);
};

async function registrar(chave: string): Promise<void> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const r = await navigator.serviceWorker.ready;
  let a = await r.pushManager.getSubscription();
  if (a && !mesmaChave(a, chave)) { await a.unsubscribe(); a = null; }
  a ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(chave) });
  const j = a.toJSON();
  const { error } = (await getSupabase()?.rpc("app_aparelho_registrar", { p_endpoint: a.endpoint, p_p256dh: j.keys?.["p256dh"] ?? "", p_auth: j.keys?.["auth"] ?? "", p_nome: nomeAparelho() })) ?? { error: new Error("não conectado") };
  if (error) throw new Error(error.message);
  try { localStorage.setItem(LIGADO, "1"); } catch { /* sem armazenamento */ }
}

/** Abre o pedido de autorização do navegador. Tem de ser chamado direto no toque do botão, antes de qualquer espera. Depois de um "não", o navegador não pergunta mais. */
export const pedirAutorizacao = (): Promise<NotificationPermission> => (temPush() ? Notification.requestPermission() : Promise.resolve("denied" as const));
export const autorizacao = (): NotificationPermission | null => (temPush() ? Notification.permission : null);

/** Registra este aparelho; `doZero` refaz o endereço de envio, para quando ele está ligado e os avisos não chegam. */
export async function ligarAparelho(chave: string, doZero = false): Promise<void> {
  if (doZero) await desligarAparelho();
  await registrar(chave);
}

export async function desligarAparelho(): Promise<void> {
  try { localStorage.removeItem(LIGADO); } catch { /* sem armazenamento */ }
  if (typeof navigator === "undefined" || !temPush()) return;
  const a = await assinatura();
  if (!a) return;
  await getSupabase()?.rpc("app_aparelho_desligar", { p_endpoint: a.endpoint });
  await a.unsubscribe();
}
/** Desliga outro aparelho da mesma pessoa. */
export async function desligarOutro(id: number): Promise<void> {
  const { error } = (await getSupabase()?.rpc("app_aparelho_desligar", { p_id: id })) ?? { error: null };
  if (error) throw new Error(error.message);
}

/** Ao abrir o VAR: o celular troca o endereço de tempos em tempos; quem já tinha ligado continua recebendo. */
export async function manterAparelho(chave: string | null, finais: string[]): Promise<void> {
  let ligado = false;
  try { ligado = lerGuardado(LIGADO) === "1"; } catch { /* sem armazenamento */ }
  if (!ligado || !chave || !temPush() || Notification.permission !== "granted") return;
  const a = await assinatura();
  if (!a || !finais.includes(a.endpoint.slice(-12)) || !mesmaChave(a, chave)) await registrar(chave);
}
