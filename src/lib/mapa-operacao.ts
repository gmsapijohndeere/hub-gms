import { Inflate, Unzip, UnzipInflate } from "fflate";
import { filtrarColheita, ordemDeTrabalho, type PontosColheita } from "./filtro-colheita";
import { contarMapa } from "./medidor";
import { corrigirPassadas, interpolar, valorEm } from "./superficie-colheita";
import { getSupabase } from "./supabase";

/**
 * Mapa do trabalho num talhão a partir do shapefile exportado pela John Deere (Field Operations API): uma operação
 * ou várias somadas (as máquinas, os dias e as operações da John Deere que formam o mesmo trabalho no talhão).
 * O arquivo chega pela função `jd-mapa` (repassa o ZIP do S3 da John Deere, com autenticação do usuário do VAR),
 * sempre na resolução de um registro por segundo: dezenas de vezes menor que o registro por seção e igual nos totais.
 * Cada registro é a faixa que a máquina cobriu naquele segundo (largura × distância, no rumo dela): o mapa pinta
 * a faixa inteira, e não só o ponto, para a cobertura aparecer como ela é no campo.
 */

const BASE = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) || "https://smcqpshsighimqceumbc.supabase.co";
const FN_URL = `${BASE}/functions/v1/jd-mapa`;
/** Até este tamanho o arquivo vem num pedido só; acima, em pedaços (o navegador não segura tudo de uma vez). */
const INTEIRO_ATE = 24 * 1048576;

export type Progresso = (msg: string, pct?: number) => void;

/** O arquivo da operação passa do tamanho combinado: quem chama pergunta antes de baixar (cada mapa baixado gasta a cota de saída do Supabase). */
/** Começo do aviso de progresso enquanto a John Deere prepara os dados (a tela oferece o "Avise-me" nessa fase). */
export const ESPERA_JD = "A John Deere está preparando";
/** A John Deere passou de 7 minutos preparando os dados: a tela para de perguntar (o preparo continua do lado dela). */
export class EsperaLonga extends Error {
  constructor() { super("A John Deere ainda está preparando os dados."); this.name = "EsperaLonga"; }
}
export class ArquivoGrande extends Error {
  constructor(public readonly bytes: number) { super("arquivo grande"); this.name = "ArquivoGrande"; }
}

export interface Camada {
  chave: string;
  rotulo: string;
  unidade: string;
  /** média por célula (0 = sem dado) */
  valores: Float32Array;
}

export interface Classe {
  de: number; ate: number; cor: string; pct: number; ha: number;
  /** O maior valor é um pico de sensor (mais de 3 vezes o início da classe): a legenda mostra "X ou mais". */
  semTeto?: boolean;
}

export interface MapaOperacao {
  nx: number; ny: number; cellM: number;
  bbox: [number, number, number, number];
  camadas: Camada[];
  /** Contorno do talhão (anéis de [lon, lat]), quando conhecido. */
  contorno: number[][][] | null;
  /** true quando o trabalho pegou só um canto pequeno do talhão e o mapa enquadra esse canto. */
  recorte: boolean;
  /** Mapa de várias operações: a hora do último ponto de cada uma (diz se o mapa guardado ainda vale). */
  fimPorOp?: Record<string, string>;
  /** Colheita com produtividade: o VAR já tentou o mapa corrigido (mapa guardado sem esta marca é refeito uma vez). */
  correcao?: number;
  /** Aplicação em que duas operações passaram no mesmo chão: nessas áreas o mapa mostra a soma das doses. */
  doseSomada?: boolean;
  /** Onde a máquina passou, em grade grossa (COB × COB bits, do sul para o norte, em base64): desenha a localização no talhão. */
  cobertura: string | null;
  stats: {
    pontos: number; validos: number; descartados: number;
    /** soma de largura × distância (conta de novo o que foi repassado) */
    areaBrutaHa: number;
    /** área pintada no mapa, sem contar duas vezes a sobreposição */
    areaCoberturaHa: number;
    sobreposicaoPct: number | null;
    volumeL: number;
    taxaMediaPond: number | null; taxaAlvoPond: number | null; cvPct: number | null;
    dentro5Pct: number | null; dentro10Pct: number | null; dentro20Pct: number | null;
    velMedia: number | null; elevMedia: number | null; combustivelL: number | null;
    temp: number | null; umidade: number | null; deltaT: number | null; condPct: number | null;
    /** Precisão da taxa: % da área com taxa aplicada dentro de ±20 % do alvo. */
    precisaoPct: number | null;
    inicioIso: string | null; fimIso: string | null;
    tempIni: number | null; tempFim: number | null;
    ventoMedia: number | null; ventoDir: string | null; ventoIni: { vel: number; dir: string } | null; ventoFim: { vel: number; dir: string } | null;
    ceu: string | null;
  };
  maquinas: { id: string; nome: string; serie: string; operador: string; pontos: number }[];
  produto: string;
  meta: Record<string, unknown> | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tokenUsuario(): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error("não conectado");
  const { data } = await sb.auth.getSession();
  const t = data.session?.access_token;
  if (!t) throw new Error("Sessão expirada — entre novamente no VAR.");
  return t;
}

async function pedir(op: string, tk: string, range?: string, signal?: AbortSignal) {
  const r = await fetch(`${FN_URL}?op=${op}&resolucao=OneHertz`, { headers: { Authorization: `Bearer ${tk}`, ...(range ? { Range: range } : {}) }, signal: signal ?? null });
  // pedaço de arquivo: é sempre lido até o fim, então já entra na conta do que o VAR baixou (o arquivo inteiro é contado por quem o lê)
  if (range && r.status === 206) contarMapa(Number(r.headers.get("content-length")) || 0, true);
  return r;
}

const erroDaResposta = async (r: Response) => {
  const j = await r.json().catch(() => ({}) as { erro?: string });
  return new Error((j as { erro?: string }).erro ?? `Erro ${r.status} ao obter o arquivo do mapa.`);
};

/** Faz o pedido e espera a John Deere terminar de gerar o arquivo. Devolve a resposta já com o conteúdo a caminho. */
async function pedirPronto(op: string, tk: string, prog: Progresso, range: string | undefined, signal?: AbortSignal): Promise<Response> {
  const t0 = Date.now();
  for (;;) {
    const r = await pedir(op, tk, range, signal);
    if (r.status === 200 || r.status === 206) return r;
    if (r.status !== 202) throw await erroDaResposta(r);
    await r.body?.cancel();
    if (Date.now() - t0 > 420_000) throw new EsperaLonga();
    const seg = Math.round((Date.now() - t0) / 1000);
    prog(`${ESPERA_JD} os dados desta operação (${seg < 90 ? `${seg} s` : `${Math.floor(seg / 60)} min ${seg % 60} s`})…`, Math.min(0.1, seg / 2400));
    await sleep(seg < 20 ? 4000 : seg < 120 ? 8000 : 15000); // espera longa: pergunta menos vezes (cada pergunta é uma chamada de função)
  }
}

interface Ent { nome: string; metodo: number; comp: number; desc: number; off: number }

async function lerDiretorio(op: string, tk: string, total: number, signal?: AbortSignal): Promise<Ent[]> {
  const n = Math.min(total, 65536);
  const r = await pedir(op, tk, `bytes=${total - n}-${total - 1}`, signal);
  const cauda = new Uint8Array(await r.arrayBuffer());
  const dv = new DataView(cauda.buffer);
  let e = cauda.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Arquivo ZIP inválido.");
  const cdSize = dv.getUint32(e + 12, true), cdOff = dv.getUint32(e + 16, true);
  if (cdOff === 0xffffffff) throw new Error("ZIP64 não suportado.");
  const r2 = await pedir(op, tk, `bytes=${cdOff}-${cdOff + cdSize - 1}`, signal);
  const cd = new Uint8Array(await r2.arrayBuffer());
  const d = new DataView(cd.buffer);
  const ents: Ent[] = [];
  let p = 0;
  while (p + 46 <= cd.length && d.getUint32(p, true) === 0x02014b50) {
    const nl = d.getUint16(p + 28, true), el = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
    let comp = d.getUint32(p + 20, true), desc = d.getUint32(p + 24, true), off = d.getUint32(p + 42, true);
    if (comp === 0xffffffff || desc === 0xffffffff || off === 0xffffffff) {
      // ZIP64: os tamanhos reais ficam no campo extra 0x0001 (só os campos que valem 0xFFFFFFFF, nesta ordem)
      let q = p + 46 + nl;
      const fimExtra = q + el;
      while (q + 4 <= fimExtra) {
        const id = d.getUint16(q, true), sz = d.getUint16(q + 2, true);
        if (id === 1) {
          let r = q + 4;
          const le8 = () => { const v = Number(d.getBigUint64(r, true)); r += 8; return v; };
          if (desc === 0xffffffff) desc = le8();
          if (comp === 0xffffffff) comp = le8();
          if (off === 0xffffffff) off = le8();
          break;
        }
        q += 4 + sz;
      }
    }
    ents.push({ nome: new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl)), metodo: d.getUint16(p + 10, true), comp, desc, off });
    p += 46 + nl + el + cl;
  }
  return ents;
}

/**
 * Descompacta (deflate bruto) em fluxo. Usa fflate em vez de DecompressionStream porque o Chrome
 * rejeita o arquivo inteiro ("Junk found after end of compressed data") quando sobram bytes depois
 * do fim do bloco compactado, como acontece em alguns ZIPs da John Deere. Aqui o excedente é ignorado.
 */
function inflarFluxo(origem: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const rd = origem.getReader();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  let fim = false;
  const inf = new Inflate((chunk) => { if (!fim) ctrl.enqueue(chunk); });
  const FATIA = 32768; // fatias pequenas evitam alocar centenas de MB de uma vez
  return new ReadableStream<Uint8Array>({
    start(c) { ctrl = c; },
    async pull(c) {
      try {
        const { value, done } = await rd.read();
        if (done) { fim = true; c.close(); return; }
        for (let i = 0; i < value.length && !fim; i += FATIA) inf.push(value.subarray(i, Math.min(i + FATIA, value.length)));
      } catch (e) { c.error(e); }
    },
    cancel(m) { fim = true; return rd.cancel(m); },
  });
}

async function abrirEntrada(op: string, tk: string, e: Ent, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const lh = new Uint8Array(await (await pedir(op, tk, `bytes=${e.off}-${e.off + 29}`, signal)).arrayBuffer());
  const ld = new DataView(lh.buffer);
  const ini = e.off + 30 + ld.getUint16(26, true) + ld.getUint16(28, true);
  const r = await pedir(op, tk, `bytes=${ini}-${ini + e.comp - 1}`, signal);
  if (!r.body) throw new Error("Resposta sem corpo.");
  return e.metodo === 0 ? r.body : inflarFluxo(r.body);
}

async function lerInteiro(op: string, tk: string, e: Ent, signal?: AbortSignal, onPct?: (p: number) => void): Promise<Uint8Array> {
  const s = await abrirEntrada(op, tk, e, signal);
  const out = new Uint8Array(e.desc);
  let p = 0;
  const rd = s.getReader();
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    const n = Math.min(value.length, out.length - p);
    out.set(n < value.length ? value.subarray(0, n) : value, p); p += n;
    onPct?.(p / e.desc);
    if (n < value.length) break; // excedente além do tamanho declarado
  }
  if (p < e.desc) throw new Error(`Arquivo incompleto (${e.nome}).`);
  return out;
}

function num(b: Uint8Array, o: number, len: number): number {
  let i = o;
  const f = o + len;
  while (i < f && b[i] === 32) i++;
  let neg = false;
  if (b[i] === 45) { neg = true; i++; }
  let v = 0;
  while (i < f && b[i] >= 48 && b[i] <= 57) { v = v * 10 + (b[i] - 48); i++; }
  if (b[i] === 46) {
    i++;
    let s = 0.1, k = 0;
    while (i < f && k < 6 && b[i] >= 48 && b[i] <= 57) { v += (b[i] - 48) * s; s /= 10; i++; k++; }
  }
  return neg ? -v : v;
}

interface Campo { nome: string; tipo: string; len: number; off: number }

function cabecalhoDbf(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const hdr = dv.getUint16(8, true), tam = dv.getUint16(10, true);
  const campos: Campo[] = [];
  let off = 1;
  for (let o = 32; o < hdr - 1 && b[o] !== 0x0d; o += 32) {
    const len = b[o + 16];
    campos.push({ nome: new TextDecoder().decode(b.subarray(o, o + 11)).replace(/\0+$/g, "").trim(), tipo: String.fromCharCode(b[o + 11]), len, off });
    off += len;
  }
  return { hdr, tam, campos };
}

const NAO_CAMADA = new Set(["Time", "Heading", "DISTANCE", "SWATHWIDTH", "Product", "SECTIONID", "IsoTime", "Machine", "FUEL", "AIRTEMP", "WINDDRCTN", "WINDSPEED", "HUMIDITY", "SOILTEMP", "DELTAT", "ControlRate", "Crop", "Variety", "PRODUCTHASH", "VRYIELDVOL", "DRYMATTER"]);

function unidadeLegivel(u?: string): string {
  if (!u) return "";
  const m: Record<string, string> = { "l1ha-1": "l/ha", "kg1ha-1": "kg/ha", "km1hr-1": "km/h", "m": "m", "prcnt": "%", "C": "°C", "ha-1": "/ha", "seeds1ha-1": "sementes/ha", "t1ha-1": "t/ha" };
  if (m[u]) return m[u];
  return u.replace(/(\w+?)1(\w+)-1/, "$1/$2").replace("hr", "h");
}

interface Atributo { Name: string; Unit?: string; Description?: string }

const RAD = Math.PI / 180;
/** Lado da grade grossa de cobertura. */
const COB = 96;
const ehCelular = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform)));

interface Processador {
  /** Recebe os atributos (.dbf) em pedaços, na ordem do arquivo. */
  processar: (blk: Uint8Array) => void;
  finalizar: (meta: Record<string, unknown> | null) => MapaOperacao;
}

/** Moldura em graus: oeste, sul, leste, norte. */
export type Caixa = [number, number, number, number];

const ehShpDePontos = (shp: Uint8Array) => shp.length >= 100 && (shp.length - 100) % 28 === 0 && new DataView(shp.buffer, shp.byteOffset, shp.byteLength).getInt32(32, true) === 1;

/** Moldura dos pontos de um .shp (null quando o arquivo não traz ponto nenhum). */
export function caixaDoShp(shp: Uint8Array): Caixa | null {
  if (!ehShpDePontos(shp)) throw new Error("Formato do shapefile inesperado (esperado: pontos).");
  if (shp.length === 100) return null;
  const sv = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  return [sv.getFloat64(36, true), sv.getFloat64(44, true), sv.getFloat64(52, true), sv.getFloat64(60, true)];
}

/** Um arquivo (uma operação) entrando na grade. */
interface Arquivo {
  /** Recebe os atributos (.dbf) deste arquivo em pedaços, na ordem em que estão gravados. */
  processar: (blk: Uint8Array) => void;
  /** Fecha o arquivo com a descrição dele (máquinas, produtos, unidades). Devolve a hora do último ponto dele. */
  terminar: (meta: Record<string, unknown> | null) => string | null;
}
export interface Grade { arquivo: (shp: Uint8Array) => Arquivo; finalizar: () => MapaOperacao }

/** Camada de produtividade da colheita e a camada corrigida feita a partir dela. */
const PROD = "WetMass";
export const PROD_CORRIGIDA = "ProdCorrigida";
/** Versão do cálculo e do desenho do mapa corrigido: ao mudar, os mapas de colheita guardados são refeitos uma vez. */
const VERSAO_CORRIGIDO = 2;
/** Suavização do mapa corrigido, em metros: tira as manchinhas menores que a precisão do monitor de colheita. */
const SUAVE_CORRIGIDO_M = 22;
/** Com menos registros que isto não há o que corrigir (pedaço pequeno de talhão). */
const MIN_CORRIGIR = 3000;

/** "2026-12-05T18:46:32.600Z" (nos bytes do arquivo) em segundos. */
function segundosIso(b: Uint8Array, o: number): number {
  const d = (k: number, n: number) => { let v = 0; for (let q = 0; q < n; q++) v = v * 10 + (b[o + k + q]! - 48); return v; };
  const t = Date.UTC(d(0, 4), d(5, 2) - 1, d(8, 2), d(11, 2), d(14, 2), d(17, 2)) / 1000 + (b[o + 19] === 46 ? d(20, 3) / 1000 : 0);
  return Number.isFinite(t) ? t : 0;
}

/** Células da grade dentro do contorno (anéis de [lon, lat]; um anel dentro de outro é buraco). */
function mascaraDoContorno(anel: number[][][], nx: number, ny: number, cell: number, minLon: number, minLat: number, kx: number, ky: number): Uint8Array {
  const m = new Uint8Array(nx * ny), xs: number[] = [];
  const an = anel.map((r) => r.map((q) => [((q[0]! - minLon) * kx) / cell, ((q[1]! - minLat) * ky) / cell] as const));
  for (let iy = 0; iy < ny; iy++) {
    const yc = iy + 0.5;
    xs.length = 0;
    for (const r of an) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + ((yc - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    for (let q = 0; q + 1 < xs.length; q += 2) for (let ix = Math.max(0, Math.ceil(xs[q]! - 0.5)), f = Math.min(nx - 1, Math.ceil(xs[q + 1]! - 0.5) - 1); ix <= f; ix++) m[iy * nx + ix] = 1;
  }
  return m;
}

/**
 * Produtividade corrigida na grade do mapa: limpa as leituras, iguala máquinas e passadas e interpola (ver superficie-colheita).
 * A média fica a do mapa das máquinas (sem o 1 % de cada ponta), para o número do talhão ser um só. Devolve null quando não há o que corrigir.
 */
function camadaCorrigida(arquivos: PontosColheita[], nx: number, ny: number, cell: number, anel: number[][][] | null, minLon: number, minLat: number, kx: number, ky: number): Float32Array | null {
  const n = arquivos.reduce((a, c) => a + c.n, 0);
  if (n < MIN_CORRIGIR) return null;
  const P: PontosColheita = { n, x: new Float32Array(n), y: new Float32Array(n), v: new Float32Array(n), vel: new Float32Array(n), t: new Float64Array(n), area: new Float32Array(n), largura: new Float32Array(n), rumo: new Float32Array(n), maquina: new Int32Array(n), dentro: new Uint8Array(n) };
  let o = 0;
  for (const c of arquivos) {
    for (const k of ["x", "y", "v", "vel", "t", "area", "largura", "rumo", "maquina", "dentro"] as const) (P[k] as Float32Array).set((c[k] as Float32Array).subarray(0, c.n), o);
    o += c.n;
  }
  const mascara = anel ? mascaraDoContorno(anel, nx, ny, cell, minLon, minLat, kx, ky) : null;
  if (mascara) for (let i = 0; i < n; i++) { const ix = Math.floor(P.x[i]! / cell), iy = Math.floor(P.y[i]! / cell); P.dentro[i] = ix >= 0 && iy >= 0 && ix < nx && iy < ny ? mascara[iy * nx + ix]! : 0; }
  const ordem = ordemDeTrabalho(P), motivo = filtrarColheita(P, undefined, ordem);
  let bons = 0;
  for (let i = 0; i < n; i++) if (!motivo[i]) bons++;
  if (bons < MIN_CORRIGIR) return null;
  // média das leituras sem o 1 % de cada ponta, ponderada pela área
  const ord = Float32Array.from(P.v).sort(), lo = ord[Math.floor((n - 1) * 0.01)]!, hi = ord[Math.floor((n - 1) * 0.99)]!;
  let sv = 0, sa = 0;
  for (let i = 0; i < n; i++) if (P.v[i]! >= lo && P.v[i]! <= hi) { sv += P.v[i]! * P.area[i]!; sa += P.area[i]!; }
  const op = { celulaM: 5, vizinhoM: 16, regiaoM: 40, suaveM: SUAVE_CORRIGIDO_M, limitePassada: 0.25, pausaS: 45, viradaGraus: 30, ...(sa > 0 ? { mediaAlvo: sv / sa } : {}) };
  const sup = interpolar(P, corrigirPassadas(P, motivo, op, ordem), nx * cell, ny * cell, op);
  const out = new Float32Array(nx * ny);
  let com = 0;
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const k = iy * nx + ix;
    if (mascara && !mascara[k]) continue;
    const val = valorEm(sup, (ix + 0.5) * cell, (iy + 0.5) * cell);
    if (val > 0) { out[k] = val; com++; }
  }
  return com ? out : null;
}

/**
 * O mapa é do talhão: ele aparece inteiro, com o que ainda não foi feito em cinza. Só um trabalho minúsculo
 * (moldura menor que 1/25 da moldura do talhão) é enquadrado sozinho, para não sumir no desenho.
 */
const TALHAO_INTEIRO_ATE = 25;
/** Ordem das camadas: a principal (taxa aplicada ou produtividade) primeiro. */
const prioridade = (nome: string) => (nome === "AppliedRate" || nome === "WetMass" ? 0 : /yield|prod|rend/i.test(nome) ? 1 : /moist|umid/i.test(nome) ? 3 : nome === "TargetRate" ? 4 : nome === "VEHICLSPEED" ? 5 : nome === "Elevation" ? 6 : 2);

/**
 * Grade do mapa: uma só para todas as operações que entram nele (o mapa do talhão junta máquinas, dias e operações).
 * `caixas` são as molduras dos arquivos; `contorno` (talhão) entra na moldura, para o talhão aparecer inteiro mesmo
 * onde nenhuma máquina passou. Cada arquivo é somado com `arquivo(shp)`: posições inteiras, atributos em fluxo.
 * `camposConhecidos`: os atributos numéricos de todos os arquivos, para a camada principal não depender de qual arquivo
 * vem primeiro (uma colhedora sem monitor de produtividade não pode tirar a produtividade do mapa das outras).
 */
export function criarGrade(caixas: Caixa[], contorno: number[][][] | null, camposConhecidos: string[] = []): Grade {
  if (!caixas.length) throw new Error("Sem pontos para montar o mapa.");
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const q of caixas) { if (q[0] < minLon) minLon = q[0]; if (q[1] < minLat) minLat = q[1]; if (q[2] > maxLon) maxLon = q[2]; if (q[3] > maxLat) maxLat = q[3]; }
  const latC = (minLat + maxLat) / 2;
  const kx = Math.cos(latC * RAD) * 111320, ky = 110574;
  // moldura: a área trabalhada com uma folga para a largura da máquina, aberta até o talhão inteiro
  const folga = 25;
  minLon -= folga / kx; maxLon += folga / kx; minLat -= folga / ky; maxLat += folga / ky;
  let anel: number[][][] | null = null, recorte = false;
  if (contorno?.length) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const r of contorno) for (const p of r) { if (p[0]! < a) a = p[0]!; if (p[0]! > c) c = p[0]!; if (p[1]! < b) b = p[1]!; if (p[1]! > d) d = p[1]!; }
    const toca = a <= maxLon && c >= minLon && b <= maxLat && d >= minLat;
    const exagero = (c - a) * kx > 12000 || (d - b) * ky > 12000;
    if (toca && !exagero) {
      anel = contorno;
      const areaCampo = (c - a) * kx * (d - b) * ky, areaOp = (maxLon - minLon) * kx * (maxLat - minLat) * ky;
      if (areaCampo <= TALHAO_INTEIRO_ATE * areaOp) { minLon = Math.min(minLon, a - folga / kx); minLat = Math.min(minLat, b - folga / ky); maxLon = Math.max(maxLon, c + folga / kx); maxLat = Math.max(maxLat, d + folga / ky); }
      else {
        recorte = true;
        const extra = Math.max(15, 0.05 * Math.max((maxLon - minLon) * kx, (maxLat - minLat) * ky));
        minLon -= extra / kx; maxLon += extra / kx; minLat -= extra / ky; maxLat += extra / ky;
      }
    }
  }
  const largM = (maxLon - minLon) * kx, altM = (maxLat - minLat) * ky;
  // 1 m é a melhor resolução que cabe na memória do navegador; em talhões grandes a célula cresce
  const limite = ehCelular() ? 2_400_000 : 4_000_000;
  let cell = 1;
  while ((largM / cell + 1) * (altM / cell + 1) > limite) cell *= 1.25;
  const nx = Math.floor(largM / cell) + 1, ny = Math.floor(altM / cell) + 1, N = nx * ny;

  /**
   * Camadas da grade, da mais importante para a menos; a primeira é a principal. `soma`/`n` dão a média das passadas
   * na célula. `acum` só existe na dose de uma aplicação feita por várias operações: guarda a soma das operações anteriores.
   */
  const L: { nome: string; soma: Float32Array; n: Uint8Array; attr?: Atributo | undefined; acum?: Float32Array }[] = [];
  /**
   * Aplicação somada de várias operações: onde duas operações passaram, o chão recebeu as duas doses, e o mapa mostra a soma
   * (dentro de cada operação continua valendo a média das passadas). Decidido no primeiro arquivo; plantio e colheita não somam.
   */
  for (const nome of [...new Set(camposConhecidos)].sort((a, b) => prioridade(a) - prioridade(b)).slice(0, 6)) L.push({ nome, soma: new Float32Array(N), n: new Uint8Array(N) });
  let somaDoses: boolean | null = null;
  const DOSE = new Set(["AppliedRate", "TargetRate"]);
  /** Células em que uma operação passou por cima de outra. */
  let cruzadas = 0;
  const vals = new Float64Array(6);
  /** Células por onde alguma máquina passou (com ou sem valor na camada principal). */
  const visto = new Uint8Array(N);
  let cob = 0, pontos = 0, comCombustivel = false, ehPlantio = false, meta1: Record<string, unknown> | null = null;
  const st = { validos: 0, descartados: 0, areaM2: 0, vol: 0, somaTpond: 0, somaApond: 0, somaA2pond: 0, d5: 0, d10: 0, d20: 0, velS: 0, velN: 0, elS: 0, elN: 0, fuS: 0, atS: 0, atN: 0, huS: 0, huN: 0, dtS: 0, dtN: 0, cN: 0, wsS: 0, wsN: 0, alvoM2: 0 };
  const dec = new TextDecoder();
  const LEN_ISO = 24; // "2026-12-05T18:46:32.600Z"
  const novoMarc = () => ({ iniK: new Uint8Array(LEN_ISO), temIni: false, iniV: 0, iniD: "", fimK: new Uint8Array(LEN_ISO), temFim: false, fimV: 0, fimD: "" });
  const mTemp = novoMarc(), mVento = novoMarc();
  const isoMin = new Uint8Array(LEN_ISO), isoMax = new Uint8Array(LEN_ISO);
  let temIso = false;
  const cmpIso = (b: Uint8Array, o: number, ref: Uint8Array) => { for (let q = 0; q < LEN_ISO; q++) { const x = b[o + q]! - ref[q]!; if (x !== 0) return x; } return 0; };
  const marcar = (m: ReturnType<typeof novoMarc>, b: Uint8Array, o: number, v: number, dir: string) => {
    if (!m.temIni || cmpIso(b, o, m.iniK) < 0) { m.iniK.set(b.subarray(o, o + LEN_ISO)); m.temIni = true; m.iniV = v; m.iniD = dir; }
    if (!m.temFim || cmpIso(b, o, m.fimK) > 0) { m.fimK.set(b.subarray(o, o + LEN_ISO)); m.temFim = true; m.fimV = v; m.fimD = dir; }
  };
  const lerTxt = (b: Uint8Array, c: Campo, o: number) => { let a = o + c.off, z = a + c.len; while (a < z && (b[a] === 32 || b[a] === 0)) a++; while (z > a && (b[z - 1] === 32 || b[z - 1] === 0)) z--; return z > a ? dec.decode(b.subarray(a, z)) : ""; };
  const moda = (m: Map<string, number>) => { let best: string | null = null, n = 0; for (const [k, v] of m) if (v > n) { best = k; n = v; } return best; };
  const dirCont = new Map<string, number>(), ceuCont = new Map<string, number>();
  /** Máquinas de todos os arquivos (a mesma máquina em duas operações conta uma vez). */
  const maquinas = new Map<string, MapaOperacao["maquinas"][number]>();
  const produtos = new Set<string>();

  // ---- colheita com produtividade: os registros ficam guardados (em colunas) para o mapa corrigido
  const colheita: PontosColheita[] = [];

  // ---- faixa de cada registro ----
  const xs = new Float64Array(4);
  /** Pinta o quadrilátero (cantos em células) nas células cujo centro cai dentro dele. Devolve quantas pintou. */
  const pintar = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number => {
    const px = [ax, bx, cx, dx], py = [ay, by, cy, dy];
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy, dy) - 0.5)), y1 = Math.min(ny - 1, Math.ceil(Math.max(ay, by, cy, dy) - 0.5) - 1);
    let pintadas = 0;
    for (let iy = y0; iy <= y1; iy++) {
      const yc = iy + 0.5;
      let n = 0;
      for (let e = 0; e < 4; e++) {
        const ya = py[e]!, yb = py[(e + 1) & 3]!;
        if ((ya <= yc) !== (yb <= yc)) { const xa = px[e]!; xs[n++] = xa + ((yc - ya) * (px[(e + 1) & 3]! - xa)) / (yb - ya); }
      }
      if (n < 2) continue;
      if (n === 2) { if (xs[0]! > xs[1]!) { const t = xs[0]!; xs[0] = xs[1]!; xs[1] = t; } }
      else xs.subarray(0, n).sort();
      for (let q = 0; q + 1 < n; q += 2) {
        const x0 = Math.max(0, Math.ceil(xs[q]! - 0.5)), x1 = Math.min(nx - 1, Math.ceil(xs[q + 1]! - 0.5) - 1);
        for (let ix = x0; ix <= x1; ix++) { celula(iy * nx + ix); pintadas++; }
      }
    }
    return pintadas;
  };
  const celula = (k: number) => {
    if (!visto[k]) { visto[k] = 1; cob++; }
    for (let j = 0; j < L.length; j++) {
      const v = vals[j]!;
      if (!(v > 0)) continue;
      const l = L[j]!;
      if (l.n[k]! >= 255) continue;
      l.soma[k] = l.soma[k]! + v; l.n[k] = l.n[k]! + 1;
    }
  };

  const arquivo = (shp: Uint8Array): Arquivo => {
    if (!ehShpDePontos(shp)) throw new Error("Formato do shapefile inesperado (esperado: pontos).");
    const sv = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
    const nPts = (shp.length - 100) / 28;
    pontos += nPts;
    let hdr: ReturnType<typeof cabecalhoDbf> | null = null;
    let resto = new Uint8Array(0);
    let i = 0;
    /** Campo deste arquivo para cada camada da grade (uma máquina pode não gravar todas). */
    let campoDe: (Campo | undefined)[] = [];
    let cIso: Campo | undefined, cWs: Campo | undefined, cWd: Campo | undefined, cSky: Campo | undefined;
    let cT: Campo | undefined, cW!: Campo, cD!: Campo, cV: Campo | undefined, cM: Campo | undefined, cEl: Campo | undefined, cFu: Campo | undefined, cAt: Campo | undefined, cHu: Campo | undefined, cDt: Campo | undefined;
    let cH: Campo | undefined, cS: Campo | undefined;
    let pc: PontosColheita | null = null;
    const nArq = colheita.length;
    const fimArq = new Uint8Array(LEN_ISO);
    let temFim = false;
    const maqN: Record<number, number> = {};
    // Último registro de cada trecho da máquina (máquina + seção): posição (em células), rumo e largura.
    const trilhas = new Map<number, { x: number; y: number; ux: number; uy: number; w: number }>();

    const processar = (blk: Uint8Array) => {
      let buf = blk;
      if (resto.length) { buf = new Uint8Array(resto.length + blk.length); buf.set(resto); buf.set(blk, resto.length); }
      let p = 0;
      if (!hdr) {
        if (buf.length < 8192 && buf.length < 32 + 33) { resto = buf.slice(); return; }
        const tamCab = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint16(8, true);
        if (buf.length < tamCab) { resto = buf.slice(); return; }
        hdr = cabecalhoDbf(buf);
        p = hdr.hdr;
        const campos = hdr.campos;
        const f = (n: string) => campos.find((c) => c.nome === n);
        cT = f("TargetRate"); cW = f("SWATHWIDTH")!; cD = f("DISTANCE")!; cV = f("VEHICLSPEED"); cM = f("Machine"); cEl = f("Elevation"); cFu = f("FUEL");
        cAt = f("AIRTEMP"); cHu = f("HUMIDITY"); cDt = f("DELTAT");
        cIso = f("IsoTime"); cWs = f("WINDSPEED"); cWd = f("WINDDRCTN"); cSky = f("SKYCNDTN");
        cH = f("Heading"); cS = f("SECTIONID");
        if (cIso && cIso.len < LEN_ISO) cIso = undefined;
        if (!cW || !cD) throw new Error("Atributos de largura/distância ausentes no arquivo.");
        // as camadas são as do primeiro arquivo; os seguintes completam o que ele não tinha (até seis)
        for (const c of campos.filter((c) => c.tipo === "N" && !NAO_CAMADA.has(c.nome)).sort((a, b) => prioridade(a.nome) - prioridade(b.nome))) {
          if (L.length < 6 && !L.some((l) => l.nome === c.nome)) L.push({ nome: c.nome, soma: new Float32Array(N), n: new Uint8Array(N) });
        }
        if (!L.length) throw new Error("Nenhum atributo numérico para mapear.");
        somaDoses ??= caixas.length > 1 && L[0]!.nome === "AppliedRate" && !campos.some((c) => c.nome === "Variety");
        if (somaDoses) for (const l of L) if (DOSE.has(l.nome)) l.acum ??= new Float32Array(N);
        campoDe = L.map((l) => campos.find((c) => c.nome === l.nome && c.tipo === "N"));
        if (cFu) comCombustivel = true;
        if (L[0]!.nome === PROD && campoDe[0]) {
          pc = { n: 0, x: new Float32Array(nPts), y: new Float32Array(nPts), v: new Float32Array(nPts), vel: new Float32Array(nPts), t: new Float64Array(nPts), area: new Float32Array(nPts), largura: new Float32Array(nPts), rumo: new Float32Array(nPts), maquina: new Int32Array(nPts), dentro: new Uint8Array(nPts) };
          colheita.push(pc);
        }
      }
      const tam = hdr.tam;
      const principal = campoDe[0];
      const ehTaxa = L[0]!.nome === "AppliedRate" && !!cT;
      // Dose zero = máquina sem aplicar ou plantar: o registro fica fora. Nas outras camadas principais (produtividade) o
      // registro vale mesmo sem valor: a máquina passou ali e não mediu (colhedora sem monitor de produtividade).
      const exigeValor = L[0]!.nome === "AppliedRate";
      while (p + tam <= buf.length && i < nPts) {
        const w = num(buf, p + cW.off, cW.len), d = num(buf, p + cD.off, cD.len);
        const vp = principal ? num(buf, p + principal.off, principal.len) : 0;
        const t = cT ? num(buf, p + cT.off, cT.len) : 0;
        const o = 100 + i * 28;
        const x1 = ((sv.getFloat64(o + 12, true) - minLon) * kx) / cell, y1 = ((sv.getFloat64(o + 20, true) - minLat) * ky) / cell;
        const chave = (cM ? num(buf, p + cM.off, cM.len) : 0) * 1_000_000 + (cS ? num(buf, p + cS.off, cS.len) : 0);
        const ant = trilhas.get(chave);
        // rumo: o do arquivo; sem ele, o do deslocamento desde o registro anterior do mesmo trecho
        let ux = 0, uy = 0;
        if (cH) { const h = num(buf, p + cH.off, cH.len) * RAD; ux = Math.sin(h); uy = Math.cos(h); }
        else if (ant) { const ex = x1 - ant.x, ey = y1 - ant.y, m = Math.hypot(ex, ey); if (m > 1e-6) { ux = ex / m; uy = ey / m; } }
        if (w <= 0 || (exigeValor && vp <= 0) || (ehTaxa && (t > 0 ? vp > 5 * t : vp > 2000))) st.descartados++;
        else {
          st.validos++;
          const ar = w * d;
          st.areaM2 += ar;
          if (ehTaxa) {
            st.vol += (vp * ar) / 10000; st.somaApond += vp * ar; st.somaTpond += t * ar; st.somaA2pond += vp * vp * ar;
            if (t > 0) { st.alvoM2 += ar; const e = Math.abs(vp - t) / t; if (e <= 0.05) st.d5 += ar; if (e <= 0.1) st.d10 += ar; if (e <= 0.2) st.d20 += ar; }
          }
          if (cV) { const v = num(buf, p + cV.off, cV.len); if (v > 0) { st.velS += v; st.velN++; } }
          if (cEl) { const v = num(buf, p + cEl.off, cEl.len); if (v !== 0) { st.elS += v; st.elN++; } }
          if (cFu) st.fuS += num(buf, p + cFu.off, cFu.len);
          // sensores desligados gravam 0: só entram na média as leituras válidas
          const oIso = cIso ? p + cIso.off : -1;
          if (oIso >= 0) {
            if (!temIso || cmpIso(buf, oIso, isoMin) < 0) isoMin.set(buf.subarray(oIso, oIso + LEN_ISO));
            if (!temIso || cmpIso(buf, oIso, isoMax) > 0) isoMax.set(buf.subarray(oIso, oIso + LEN_ISO));
            temIso = true;
            if (!temFim || cmpIso(buf, oIso, fimArq) > 0) { fimArq.set(buf.subarray(oIso, oIso + LEN_ISO)); temFim = true; }
          }
          // sem sensor a máquina grava 0 °F, que chega como -17,8 °C: não é leitura
          if (cAt) { const v = num(buf, p + cAt.off, cAt.len); if (v !== 0 && Math.abs(v + 17.7778) > 0.05) { st.atS += v; st.atN++; if (oIso >= 0) marcar(mTemp, buf, oIso, v, ""); } }
          if (cWs) {
            const v = num(buf, p + cWs.off, cWs.len);
            if (v > 0) {
              st.wsS += v; st.wsN++;
              const dr = cWd ? lerTxt(buf, cWd, p) : "";
              if (dr) dirCont.set(dr, (dirCont.get(dr) ?? 0) + 1);
              if (oIso >= 0) marcar(mVento, buf, oIso, v, dr);
            }
          }
          if (cSky) { const ce = lerTxt(buf, cSky, p); if (ce) ceuCont.set(ce, (ceuCont.get(ce) ?? 0) + 1); }
          if (cHu) { const v = num(buf, p + cHu.off, cHu.len); if (v > 0) { st.huS += v; st.huN++; } }
          if (cDt) { const v = num(buf, p + cDt.off, cDt.len); if (v > 0) { st.dtS += v; st.dtN++; } }
          st.cN++;
          if (pc && vp > 0) {
            const q = pc.n++;
            pc.x[q] = x1 * cell; pc.y[q] = y1 * cell; pc.v[q] = vp; pc.vel[q] = cV ? num(buf, p + cV.off, cV.len) : 0; pc.area[q] = ar; pc.largura[q] = w;
            pc.t[q] = oIso >= 0 ? segundosIso(buf, oIso) : i; pc.rumo[q] = (Math.atan2(ux, uy) / RAD + 360) % 360;
            pc.maquina[q] = nArq * 1000 + (cM ? num(buf, p + cM.off, cM.len) : 0); pc.dentro[q] = 1;
          }
          if (cM) { const m = num(buf, p + cM.off, cM.len); maqN[m] = (maqN[m] ?? 0) + 1; }
          for (let j = 0; j < campoDe.length; j++) { const c = campoDe[j]; vals[j] = j === 0 ? vp : c ? num(buf, p + c.off, c.len) : 0; }
          // a faixa vai da posição anterior até esta; num trecho novo (ou depois de um salto), recua a distância percorrida no rumo
          const hw = w / 2 / cell, dc = d / cell;
          const n1x = uy, n1y = -ux; // à direita do rumo
          let x0 = x1 - ux * dc, y0 = y1 - uy * dc, n0x = n1x, n0y = n1y;
          if (ant && Math.abs(ant.w - w) < 0.05 && ant.ux * ux + ant.uy * uy > 0.3) {
            const passo = Math.hypot(x1 - ant.x, y1 - ant.y);
            if (passo >= dc * 0.4 && passo <= dc * 1.8 + 1 / cell) { x0 = ant.x; y0 = ant.y; n0x = ant.uy; n0y = -ant.ux; }
          }
          if (ux !== 0 || uy !== 0) {
            const feitas = pintar(x0 - hw * n0x, y0 - hw * n0y, x0 + hw * n0x, y0 + hw * n0y, x1 + hw * n1x, y1 + hw * n1y, x1 - hw * n1x, y1 - hw * n1y);
            // faixa mais estreita que a célula (seção de bico): garante a célula do meio
            if (!feitas) { const ix = Math.floor((x0 + x1) / 2), iy = Math.floor((y0 + y1) / 2); if (ix >= 0 && ix < nx && iy >= 0 && iy < ny) celula(iy * nx + ix); }
          } else { const ix = Math.floor(x1), iy = Math.floor(y1); if (ix >= 0 && ix < nx && iy >= 0 && iy < ny) celula(iy * nx + ix); }
        }
        if (ux !== 0 || uy !== 0) { if (ant) { ant.x = x1; ant.y = y1; ant.ux = ux; ant.uy = uy; ant.w = w; } else trilhas.set(chave, { x: x1, y: y1, ux, uy, w }); }
        i++; p += tam;
      }
      resto = buf.slice(p);
    };

    const terminar = (meta: Record<string, unknown> | null): string | null => {
      // dose somada: a média desta operação entra no acumulado, e a célula fica livre para a operação seguinte
      for (const l of L) {
        const { acum, soma, n } = l, conta = l === L[0];
        if (acum) for (let k = 0; k < N; k++) if (n[k]) { if (conta && acum[k]! > 0) cruzadas++; acum[k] = acum[k]! + soma[k]! / n[k]!; soma[k] = 0; n[k] = 0; }
      }
      meta1 ??= meta;
      const attrs: Record<string, Atributo> = {};
      for (const a of ((meta?.["DataAttributes"] as Atributo[] | undefined) ?? [])) attrs[a.Name] = a;
      for (const l of L) l.attr ??= attrs[l.nome];
      if (/seed/i.test(String(meta?.["Operation"] ?? ""))) ehPlantio = true;
      const usoMaq = (meta?.["MachineUsage"] as Record<string, { MachineName?: string; MachineSerial?: string; OperatorName?: string }> | undefined) ?? {};
      for (const [id, n] of Object.entries(maqN)) {
        const nome = usoMaq[id]?.MachineName ?? `Máquina ${id}`, serie = usoMaq[id]?.MachineSerial ?? "";
        const k = `${nome}|${serie}`, ja = maquinas.get(k);
        if (ja) ja.pontos += n;
        else maquinas.set(k, { id, nome, serie, operador: (usoMaq[id]?.OperatorName ?? "").trim(), pontos: n });
      }
      for (const p of ((meta?.["Products"] as { ProductName?: string }[] | undefined) ?? [])) if (p.ProductName) produtos.add(p.ProductName);
      return temFim ? dec.decode(fimArq) : null;
    };
    return { processar, terminar };
  };

  const finalizar = (): MapaOperacao => {
    if (!L.length) throw new Error("Arquivo de atributos vazio.");
    // só vale chamar de dose somada quando houve mesmo passada de uma operação sobre a outra (0,2 ha e 1 % da área coberta)
    const doseSomada = !!somaDoses && cruzadas * cell * cell >= 2000 && cruzadas >= 0.01 * cob;
    const camadas: Camada[] = L.map(({ nome, soma, n, acum, attr: a }) => {
      const proprio = CAMADAS_VAR[nome], conv = proprio?.fator?.[a?.Unit ?? ""];
      const v = acum ?? soma, por = conv?.por ?? 1; // valor por célula, no próprio vetor (economiza memória)
      if (acum) { if (por !== 1) for (let k = 0; k < N; k++) acum[k] = acum[k]! * por; }
      else for (let k = 0; k < N; k++) v[k] = n[k] ? (soma[k]! / n[k]!) * por : 0;
      const rotulo = nome === "AppliedRate" ? (ehPlantio ? "População plantada" : doseSomada ? "Dose aplicada" : "Taxa aplicada") : nome === "TargetRate" ? (ehPlantio ? "População alvo" : doseSomada ? "Dose alvo" : "Taxa alvo") : proprio?.rotulo ?? a?.Description ?? nome;
      return { chave: nome, rotulo, unidade: conv?.unidade ?? unidadeLegivel(a?.Unit), valores: v };
    });
    try {
      const corr = camadaCorrigida(colheita, nx, ny, cell, anel, minLon, minLat, kx, ky);
      if (corr && camadas[0]) {
        const por = CAMADAS_VAR[PROD]?.fator?.[L[0]!.attr?.Unit ?? ""]?.por ?? 1;
        if (por !== 1) for (let k = 0; k < N; k++) corr[k] = corr[k]! * por;
        camadas.push({ chave: PROD_CORRIGIDA, rotulo: "Produtividade corrigida", unidade: camadas[0].unidade, valores: corr });
      }
    } catch { /* sem o mapa corrigido: o mapa das máquinas segue igual */ }
    const tentouCorrigir = L[0]!.nome === PROD;
    const temTaxa = st.areaM2 > 0 && L[0]!.nome === "AppliedRate";
    const taxaMed = temTaxa ? st.somaApond / st.areaM2 : null;
    const dp = temTaxa && taxaMed != null ? Math.sqrt(Math.max(0, st.somaA2pond / st.areaM2 - taxaMed * taxaMed)) : null;
    const comAlvo = temTaxa && st.alvoM2 > 0;
    const cobHa = (cob * cell * cell) / 10000, brutaHa = st.areaM2 / 10000;
    // onde as máquinas passaram, em grade grossa (para o desenho da localização no talhão)
    const bits = new Uint8Array((COB * COB) / 8);
    for (let y = 0; y < ny; y++) { const gy = Math.floor((y * COB) / ny); for (let x = 0; x < nx; x++) if (visto[y * nx + x]) { const b = gy * COB + Math.floor((x * COB) / nx); bits[b >> 3] = bits[b >> 3]! | (1 << (b & 7)); } }
    let bin = ""; for (const b of bits) bin += String.fromCharCode(b);
    return {
      nx, ny, cellM: cell, bbox: [minLon, minLat, maxLon, maxLat], camadas, maquinas: [...maquinas.values()], meta: meta1, contorno: anel, recorte, cobertura: anel ? btoa(bin) : null,
      produto: [...produtos].join(", "), ...(doseSomada ? { doseSomada } : {}), ...(tentouCorrigir ? { correcao: VERSAO_CORRIGIDO } : {}),
      stats: {
        pontos, validos: st.validos, descartados: st.descartados,
        areaBrutaHa: brutaHa, areaCoberturaHa: cobHa, sobreposicaoPct: brutaHa > 0 ? Math.max(0, (1 - cobHa / brutaHa) * 100) : null, volumeL: st.vol,
        taxaMediaPond: taxaMed, taxaAlvoPond: comAlvo ? st.somaTpond / st.alvoM2 : null, cvPct: taxaMed && dp != null ? (dp / taxaMed) * 100 : null,
        dentro5Pct: comAlvo ? (st.d5 / st.alvoM2) * 100 : null, dentro10Pct: comAlvo ? (st.d10 / st.alvoM2) * 100 : null, dentro20Pct: comAlvo ? (st.d20 / st.alvoM2) * 100 : null,
        velMedia: st.velN ? st.velS / st.velN : null, elevMedia: st.elN ? st.elS / st.elN : null, combustivelL: comCombustivel ? st.fuS : null,
        temp: st.atN ? st.atS / st.atN : null, umidade: st.huN ? st.huS / st.huN : null, deltaT: st.dtN ? st.dtS / st.dtN : null,
        condPct: st.cN ? (Math.max(st.atN, st.huN) / st.cN) * 100 : null,
        precisaoPct: comAlvo ? (st.d20 / st.alvoM2) * 100 : null,
        inicioIso: temIso ? dec.decode(isoMin) : null, fimIso: temIso ? dec.decode(isoMax) : null,
        tempIni: mTemp.temIni ? mTemp.iniV : null, tempFim: mTemp.temFim ? mTemp.fimV : null,
        ventoMedia: st.wsN ? st.wsS / st.wsN : null, ventoDir: moda(dirCont),
        ventoIni: mVento.temIni ? { vel: mVento.iniV, dir: mVento.iniD } : null, ventoFim: mVento.temFim ? { vel: mVento.fimV, dir: mVento.fimD } : null,
        ceu: moda(ceuCont),
      },
    };
  };
  return { arquivo, finalizar };
}

/** Uma operação só (um arquivo): posições (.shp, inteiro) e atributos (.dbf, em fluxo). */
export function criarProcessador(shp: Uint8Array, contorno: number[][][] | null): Processador {
  const g = criarGrade([caixaDoShp(shp) ?? [0, 0, 0, 0]], contorno);
  const a = g.arquivo(shp);
  return { processar: a.processar, finalizar: (meta) => { a.terminar(meta); return g.finalizar(); } };
}

const lerMeta = (b: Uint8Array | null): Record<string, unknown> | null => {
  if (!b) return null;
  try { return JSON.parse(new TextDecoder().decode(b)) as Record<string, unknown>; } catch { return null; }
};

/** Arquivo pequeno (o caso comum): vem num pedido só e é aberto em fluxo, na ordem em que a John Deere grava (posições, atributos, descrição). */
async function lerEmUmPedido(r: Response, contorno: number[][][] | null, prog: Progresso): Promise<MapaOperacao | null> {
  // devolve null (sem ler até o fim) quando o arquivo é grande demais para um pedido só ou vem fora da ordem esperada
  const total = Number(r.headers.get("content-length")) || 0;
  if (!r.body) throw new Error("Resposta sem corpo.");
  const rd = r.body.getReader();
  let proc: Processador | null = null, metaB: Uint8Array | null = null, foraDeOrdem = false, erro: unknown = null;
  const juntar = (alvo: (b: Uint8Array) => void) => {
    const partes: Uint8Array[] = []; let n = 0;
    return (e: unknown, c: Uint8Array, fim: boolean) => {
      if (e) { erro = e; return; }
      partes.push(c); n += c.length;
      if (fim) { const b = new Uint8Array(n); let o = 0; for (const x of partes) { b.set(x, o); o += x.length; } alvo(b); }
    };
  };
  const unz = new Unzip();
  unz.register(UnzipInflate);
  unz.onfile = (f) => {
    const nome = f.name.toLowerCase();
    if (nome.endsWith(".shp")) { f.ondata = juntar((b) => { try { proc = criarProcessador(b, contorno); } catch (e) { erro = e; } }); f.start(); }
    else if (nome.endsWith(".dbf")) {
      f.ondata = (e, c) => { if (e) { erro = e; return; } if (!proc) { foraDeOrdem = true; return; } if (!erro) { try { proc.processar(c); } catch (x) { erro = x; } } };
      f.start();
    } else if (nome.endsWith("metadata.json")) { f.ondata = juntar((b) => { metaB = b; }); f.start(); }
  };
  let lido = 0, prox = 0;
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    unz.push(value, false);
    if (erro) { await rd.cancel().catch(() => undefined); throw erro; }
    lido += value.length;
    if (foraDeOrdem || lido > INTEIRO_ATE) { await rd.cancel().catch(() => undefined); contarMapa(lido, true); return null; }
    if (lido >= prox) { prog("Montando o mapa…", total ? 0.12 + 0.85 * Math.min(1, lido / total) : undefined); prox = lido + 262144; await sleep(0); }
  }
  unz.push(new Uint8Array(0), true);
  contarMapa(lido, true);
  if (erro) throw erro;
  if (!proc) throw new Error("O arquivo não traz as camadas de pontos (shp/dbf).");
  return (proc as Processador).finalizar(lerMeta(metaB));
}

/** Arquivo grande: lê o índice e baixa posições e atributos em pedaços (os atributos nunca ficam inteiros na memória). */
async function lerEmPedacos(op: string, tk: string, total: number, contorno: number[][][] | null, prog: Progresso, signal?: AbortSignal): Promise<MapaOperacao> {
  prog("Lendo o índice do arquivo…", 0.1);
  const ents = await lerDiretorio(op, tk, total, signal);
  const eShp = ents.find((x) => x.nome.toLowerCase().endsWith(".shp"));
  const eDbf = ents.find((x) => x.nome.toLowerCase().endsWith(".dbf"));
  const eMeta = ents.find((x) => x.nome.toLowerCase().endsWith("metadata.json"));
  if (!eShp || !eDbf) throw new Error("O arquivo não traz as camadas de pontos (shp/dbf).");
  const meta = eMeta ? lerMeta(await lerInteiro(op, tk, eMeta, signal).catch(() => null)) : null;
  prog("Baixando as posições…", 0.12);
  const shp = await lerInteiro(op, tk, eShp, signal, (p) => prog("Baixando as posições…", 0.12 + p * 0.1));
  const proc = criarProcessador(shp, contorno);
  const rd = (await abrirEntrada(op, tk, eDbf, signal)).getReader();
  let lido = 0, prox = 0;
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    proc.processar(value);
    lido += value.length;
    if (lido >= prox) {
      const f = Math.min(1, lido / eDbf.desc);
      prog(`Montando o mapa: ${Math.round(f * 100)} %`, 0.22 + f * 0.75);
      prox = lido + 16 * 1048576;
      await sleep(0); // devolve o controle ao navegador para a tela não travar
    }
  }
  return proc.finalizar(meta);
}

/**
 * Baixa e processa o arquivo da operação. Costuma levar poucos segundos; a espera maior é a John Deere gerar o arquivo na primeira vez.
 * Acima de `limiteBytes` não baixa: lança ArquivoGrande com o tamanho, para a tela perguntar antes.
 */
export async function carregarMapa(op: string, prog: Progresso, signal?: AbortSignal, contorno: number[][][] | null = null, limiteBytes = Infinity): Promise<MapaOperacao> {
  const tk = await tokenUsuario();
  prog("Pedindo os dados da operação à John Deere…");
  const r = await pedirPronto(op, tk, prog, undefined, signal);
  const total = Number(r.headers.get("content-length")) || 0;
  if (total > limiteBytes) { await r.body?.cancel().catch(() => undefined); throw new ArquivoGrande(total); }
  if (r.status === 200 && total <= INTEIRO_ATE) {
    prog("Baixando os dados…", 0.12);
    const m = await lerEmUmPedido(r, contorno, prog);
    if (m) return m;
  } else await r.body?.cancel().catch(() => undefined);
  const r0 = await pedirPronto(op, tk, prog, "bytes=0-0", signal);
  const tam = Number((r0.headers.get("content-range") ?? "").split("/")[1]);
  await r0.body?.cancel().catch(() => undefined);
  if (!tam) throw new Error("Tamanho do arquivo desconhecido.");
  if (tam > limiteBytes) throw new ArquivoGrande(tam);
  return lerEmPedacos(op, tk, tam, contorno, prog, signal);
}

/** Lê um ZIP que já está inteiro na memória, em fatias (a tela não trava). Só as partes pedidas são descompactadas. */
async function percorrerZip(zip: Uint8Array, h: { shp?: (b: Uint8Array) => void; dbf?: (c: Uint8Array) => void; meta?: (b: Uint8Array) => void }, passo?: (fracao: number) => void): Promise<void> {
  let erro: unknown = null;
  const juntar = (alvo: (b: Uint8Array) => void) => {
    const partes: Uint8Array[] = []; let n = 0;
    return (e: unknown, c: Uint8Array, fim: boolean) => {
      if (e) { erro = e; return; }
      partes.push(c); n += c.length;
      if (fim) { const b = new Uint8Array(n); let o = 0; for (const x of partes) { b.set(x, o); o += x.length; } try { alvo(b); } catch (x) { erro = x; } }
    };
  };
  const unz = new Unzip();
  unz.register(UnzipInflate);
  unz.onfile = (f) => {
    const nome = f.name.toLowerCase();
    if (nome.endsWith(".shp") && h.shp) { f.ondata = juntar(h.shp); f.start(); }
    else if (nome.endsWith(".dbf") && h.dbf) {
      const dbf = h.dbf;
      f.ondata = (e, c) => { if (e) { erro = e; return; } if (!erro) { try { dbf(c); } catch (x) { erro = x; } } };
      f.start();
    } else if (nome.endsWith("metadata.json") && h.meta) { f.ondata = juntar(h.meta); f.start(); }
  };
  const FATIA = 262144;
  for (let o = 0; o < zip.length; o += FATIA) {
    unz.push(zip.subarray(o, Math.min(o + FATIA, zip.length)), false);
    if (erro) throw erro;
    passo?.(Math.min(1, (o + FATIA) / zip.length));
    await sleep(0);
  }
  unz.push(new Uint8Array(0), true);
  if (erro) throw erro;
}

/** Quantas operações cabem num mapa só (o pedido de preparo à John Deere aceita 12 por vez). */
export const MAX_OPS = 12;

/** Operação que a John Deere não tem mais (apagada ou juntada a outra depois que o VAR a registrou). */
const SUMIU = "erro 404";

/**
 * Espera a John Deere terminar de preparar os arquivos das operações: um pedido por rodada, para todas juntas.
 * Devolve as que ficaram prontas: a operação que a John Deere não tem mais fica de fora do mapa, desde que reste alguma.
 */
async function esperarProntas(ops: string[], tk: string, prog: Progresso, signal?: AbortSignal): Promise<string[]> {
  const t0 = Date.now();
  let vivas = ops;
  for (;;) {
    const r = await fetch(FN_URL, { method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" }, body: JSON.stringify({ ops: vivas }), signal: signal ?? null });
    if (!r.ok) throw await erroDaResposta(r);
    const est = ((await r.json().catch(() => ({}))) as { estados?: Record<string, string> }).estados ?? {};
    const restam = vivas.filter((o) => est[o] !== SUMIU);
    if (!restam.length) throw new Error("A John Deere não tem mais os dados desta operação (ela foi apagada ou juntada a outra).");
    vivas = restam;
    const faltam = vivas.filter((o) => est[o] !== "pronto");
    if (!faltam.length) return vivas;
    const ruim = faltam.find((o) => est[o] !== "gerando");
    if (ruim) throw new Error(est[ruim] ? `A John Deere respondeu "${est[ruim]}" para uma das operações deste talhão.` : "Uma das operações deste talhão não está no seu acesso.");
    if (Date.now() - t0 > 420_000) throw new EsperaLonga();
    const seg = Math.round((Date.now() - t0) / 1000);
    prog(`${ESPERA_JD} os dados: ${vivas.length - faltam.length} de ${vivas.length} operações prontas (${seg < 90 ? `${seg} s` : `${Math.floor(seg / 60)} min ${seg % 60} s`})…`, Math.min(0.1, seg / 2400));
    await sleep(seg < 30 ? 5000 : 10000);
  }
}

/**
 * Mapa do talhão: soma numa grade só os arquivos de todas as operações dadas (as máquinas, os dias e as operações
 * da John Deere que formam o mesmo trabalho no talhão). Com uma operação só, segue o caminho de sempre.
 * `limiteBytes` vale para a soma dos arquivos.
 */
export async function carregarMapaTalhao(ops: string[], prog: Progresso, signal?: AbortSignal, contorno: number[][][] | null = null, limiteBytes = Infinity): Promise<MapaOperacao> {
  if (ops.length === 1) return carregarMapa(ops[0]!, prog, signal, contorno, limiteBytes);
  if (!ops.length || ops.length > MAX_OPS) throw new Error("Quantidade de operações fora do que o mapa aceita.");
  const tk = await tokenUsuario();
  prog(`Pedindo à John Deere os dados das ${ops.length} operações deste talhão…`);
  ops = await esperarProntas(ops, tk, prog, signal);
  if (ops.length === 1) return carregarMapa(ops[0]!, prog, signal, contorno, limiteBytes);
  const rs = await Promise.all(ops.map((op) => pedirPronto(op, tk, prog, undefined, signal)));
  const soltar = () => Promise.all(rs.map((r) => r.body?.cancel().catch(() => undefined)));
  const tams = rs.map((r) => Number(r.headers.get("content-length")) || 0), total = tams.reduce((a, b) => a + b, 0);
  if (total > limiteBytes) { await soltar(); throw new ArquivoGrande(total); }
  if (tams.some((t) => t > INTEIRO_ATE)) { await soltar(); throw new Error("Uma das operações deste talhão é grande demais para entrar no mapa único."); }
  prog("Baixando os dados…", 0.12);
  let lido = 0;
  const zips = await Promise.all(rs.map(async (r) => {
    if (!r.body) throw new Error("Resposta sem corpo.");
    const rd = r.body.getReader(), partes: Uint8Array[] = [];
    let n = 0;
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      partes.push(value); n += value.length; lido += value.length;
      prog("Baixando os dados…", 0.12 + 0.38 * Math.min(1, lido / (total || lido)));
    }
    const z = new Uint8Array(n);
    let o = 0;
    for (const x of partes) { z.set(x, o); o += x.length; }
    return z;
  }));
  contarMapa(lido, true);
  // 1ª passada: as posições e os nomes dos atributos de cada arquivo (moldura e camadas comuns); 2ª: os atributos, somados na mesma grade
  const PARAR = Symbol("parar");
  const shps: (Uint8Array | null)[] = [], campos: string[] = [];
  for (const z of zips) {
    const lido: { shp: Uint8Array | null; cab: Uint8Array; visto: boolean } = { shp: null, cab: new Uint8Array(0), visto: false };
    try {
      await percorrerZip(z, {
        shp: (b) => { lido.shp = b; },
        dbf: (c) => {
          if (lido.visto) return;
          const j = new Uint8Array(lido.cab.length + c.length); j.set(lido.cab); j.set(c, lido.cab.length); lido.cab = j;
          if (j.length < 32 || j.length < new DataView(j.buffer).getUint16(8, true)) return;
          lido.visto = true;
          for (const f of cabecalhoDbf(j).campos) if (f.tipo === "N" && !NAO_CAMADA.has(f.nome)) campos.push(f.nome);
          if (lido.shp) throw PARAR; // posições e cabeçalho lidos: o resto do arquivo fica para a segunda passada
        },
      });
    } catch (e) { if (e !== PARAR) throw e; }
    shps.push(lido.shp && caixaDoShp(lido.shp) ? lido.shp : null);
  }
  const com = shps.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  if (!com.length) throw new Error("As operações deste talhão não trazem pontos para o mapa.");
  const g = criarGrade(com.map((i) => caixaDoShp(shps[i]!)!), contorno, campos);
  const fimPorOp: Record<string, string> = {};
  for (let k = 0; k < com.length; k++) {
    const i = com[k]!, a = g.arquivo(shps[i]!);
    let metaB: Uint8Array | null = null;
    await percorrerZip(zips[i]!, { dbf: a.processar, meta: (b) => { metaB = b; } }, (f) => prog(`Montando o mapa do talhão (${k + 1} de ${com.length})…`, 0.5 + (0.47 * (k + f)) / com.length));
    const fim = a.terminar(lerMeta(metaB));
    if (fim) fimPorOp[ops[i]!] = fim;
  }
  const m = g.finalizar();
  m.fimPorOp = fimPorOp;
  return m;
}

// ---------------------------------------------------------------- legenda e imagem

/** Cores do Operations Center (JD), do menor valor (vermelho) ao maior (verde). */
export const CORES_JD = ["#CE1126", "#F07822", "#FDB813", "#FFF200", "#C5E03C", "#7AC943", "#008D40"];

/** Quebras naturais (Fisher–Jenks) sobre histograma ponderado. Devolve limites inferiores de cada classe. */
function jenks(valores: number[], pesos: number[], k: number): number[] {
  const n = valores.length;
  if (n <= k) return valores.slice();
  const W = new Float64Array(n + 1), S = new Float64Array(n + 1), Q = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { W[i + 1] = W[i] + pesos[i]; S[i + 1] = S[i] + pesos[i] * valores[i]; Q[i + 1] = Q[i] + pesos[i] * valores[i] * valores[i]; }
  const custo = (a: number, b: number) => { const w = W[b + 1] - W[a]; if (w <= 0) return 0; const s = S[b + 1] - S[a]; return Q[b + 1] - Q[a] - (s * s) / w; };
  const D: Float64Array[] = [], P: Int32Array[] = [];
  for (let c = 0; c < k; c++) { D.push(new Float64Array(n).fill(Infinity)); P.push(new Int32Array(n)); }
  for (let j = 0; j < n; j++) D[0][j] = custo(0, j);
  for (let c = 1; c < k; c++) {
    for (let j = c; j < n; j++) {
      for (let m = c; m <= j; m++) {
        const v = D[c - 1][m - 1] + custo(m, j);
        if (v < D[c][j]) { D[c][j] = v; P[c][j] = m; }
      }
    }
  }
  const ini: number[] = [];
  let j = n - 1;
  for (let c = k - 1; c >= 1; c--) { const m = P[c][j]; ini.unshift(m); j = m - 1; }
  ini.unshift(0);
  return ini.map((x) => valores[x]);
}


export interface Imagem {
  dataUrl: string; largura: number; altura: number;
  /** Classes da legenda, do maior para o menor valor. */
  classes: Classe[];
  /** Casas decimais dos limites das classes. */
  casas: number;
  /** Média das células pintadas. */
  media: number | null;
  /** As cores no tamanho da grade (1 pixel por célula): é o que fica guardado; contorno e escala são redesenhados na abertura. */
  mini: string;
  /** Hectares em que alguma máquina passou e esta camada não tem dado (pintados com COR_SEM_DADO). */
  semDado?: number;
}

/** Passo "redondo" dos limites das classes (série 1-2-5: 1, 5, 0,2, 1000…), conforme a amplitude dos valores. */
function passoBonito(amplitude: number, k: number): number {
  if (!(amplitude > 0)) return 1;
  const alvo = amplitude / (4 * k), base = Math.pow(10, Math.floor(Math.log10(alvo)));
  return (alvo / base >= 5 ? 5 : alvo / base >= 2 ? 2 : 1) * base;
}
const casasDe = (passo: number) => Math.max(0, -Math.floor(Math.log10(passo) + 1e-9));
/** Camadas com nome e unidade próprios do VAR. `fator` converte a unidade do arquivo (t/ha → sacas de 60 kg por hectare). */
const CAMADAS_VAR: Record<string, { rotulo: string; fator?: Record<string, { por: number; unidade: string }> }> = {
  WetMass: { rotulo: "Produtividade úmida", fator: { "t1ha-1": { por: 1000 / 60, unidade: "sc/ha" }, "kg1ha-1": { por: 1 / 60, unidade: "sc/ha" } } },
  Moisture: { rotulo: "Umidade do grão" },
  VEHICLSPEED: { rotulo: "Velocidade" },
  Elevation: { rotulo: "Elevação" },
};

/**
 * Limites entre as classes: quebras naturais entre os percentis 1 e 99 (os extremos raros não gastam classe),
 * arredondadas para números fáceis de ler. `vals` vem em ordem crescente.
 */
export function limitesDasClasses(vals: ArrayLike<number>, nClasses = 7): { cortes: number[]; casas: number } {
  const n = vals.length;
  if (!n) return { cortes: [], casas: 0 };
  const lo = vals[Math.floor((n - 1) * 0.01)]!, hi = vals[Math.floor((n - 1) * 0.99)]!;
  if (!(hi - lo > Math.max(1e-9, Math.abs(hi) * 1e-4))) return { cortes: [], casas: casasDe(passoBonito(Math.abs(hi) || 1, nClasses)) };
  const NB = 160, bw = (hi - lo) / NB;
  const hist = new Array<number>(NB).fill(0);
  for (let i = 0; i < n; i++) hist[Math.min(NB - 1, Math.max(0, Math.floor((vals[i]! - lo) / bw)))]!++;
  const ocupados: { h: number; c: number }[] = [];
  hist.forEach((h, b) => { if (h > 0) ocupados.push({ h, c: lo + (b + 0.5) * bw }); });
  const inicios = jenks(ocupados.map((x) => x.c), ocupados.map((x) => x.h), Math.min(nClasses, ocupados.length));
  const passo = passoBonito(hi - lo, nClasses), casas = casasDe(passo);
  const min = vals[0]!, max = vals[n - 1]!;
  const cortes = [...new Set(inicios.slice(1).map((c) => Number((Math.round((c - bw / 2) / passo) * passo).toFixed(casas))))].filter((c) => c > min && c < max).sort((a, b) => a - b);
  return { cortes, casas };
}

/**
 * Classes do mapa corrigido: a cor diz quanto a célula está acima ou abaixo da média do talhão, em degraus de pelo menos
 * 5 % da média (número inteiro). A classe da média é a amarela; talhão uniforme fica com poucas cores, e não com as sete
 * espremidas em duas ou três sacas. `vals` vem em ordem crescente.
 */
export function classesDoCorrigido(vals: ArrayLike<number>, media: number): { cortes: number[]; cores: string[] } {
  const n = vals.length;
  if (!n || !(media > 0)) return { cortes: [], cores: [CORES_JD[3]!] };
  const lo = vals[Math.floor((n - 1) * 0.01)]!, hi = vals[Math.floor((n - 1) * 0.99)]!;
  const passo = Math.max(1, Math.ceil(0.05 * media), Math.ceil((hi - lo) / 7));
  const base = Math.floor(media / passo) * passo; // início da classe da média
  // três classes para cada lado da classe da média; as das pontas recolhem o que passar delas
  const classe = (v: number) => Math.max(-3, Math.min(3, Math.floor((v - base) / passo)));
  // meio por cento em cada ponta não ganha classe própria
  const de = classe(vals[Math.floor((n - 1) * 0.005)]!), ate = classe(vals[Math.floor((n - 1) * 0.995)]!);
  const cortes: number[] = [], cores: string[] = [];
  for (let k = de; k <= ate; k++) { if (k > de) cortes.push(base + k * passo); cores.push(CORES_JD[k + 3]!); }
  return { cortes, cores };
}

/** Desenha uma camada (alta resolução) e devolve PNG + classes da legenda (do maior para o menor valor). */
/** Cor de onde alguma máquina passou e a camada não tem dado (colhedora sem monitor de produtividade, por exemplo). */
export const COR_SEM_DADO = "#8C9AA6";

export function renderizarCamada(m: MapaOperacao, idx: number, nClasses = 7): Imagem {
  const cam = m.camadas[idx]!;
  const { nx, ny } = m;
  const v = Float32Array.from(cam.valores);
  // preenche buracos pequenos (células vazias cercadas) para não "furar" as faixas entre passadas
  for (let rodada = 0; rodada < 2; rodada++) {
    const cop = Float32Array.from(v);
    for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const k = y * nx + x;
      if (cop[k]! > 0) continue;
      let s = 0, c = 0;
      for (const kk of [k - 1, k + 1, k - nx, k + nx]) if (cop[kk]! > 0) { s += cop[kk]!; c++; }
      if (c >= 3) v[k] = s / c;
    }
  }
  let nv = 0;
  for (let k = 0; k < v.length; k++) if (v[k]! > 0) nv++;
  const vals = new Float32Array(nv);
  { let q = 0; for (let k = 0; k < v.length; k++) if (v[k]! > 0) vals[q++] = v[k]!; }
  vals.sort();
  // média sem o 1 % de cada ponta (os mesmos extremos raros que ficam fora dos limites das classes): pico de sensor não puxa a média
  let soma = 0, nMedia = 0;
  for (let i = Math.floor(nv * 0.01), fim = Math.max(i + 1, Math.ceil(nv * 0.99)); i < fim && i < nv; i++) { soma += vals[i]!; nMedia++; }
  const proprias = cam.chave === PROD_CORRIGIDA ? classesDoCorrigido(vals, nMedia ? soma / nMedia : 0) : null;
  const { cortes, casas } = proprias ? { cortes: proprias.cortes, casas: 0 } : limitesDasClasses(vals, nClasses);
  const kcl = cortes.length + 1;
  const cores = proprias ? proprias.cores : kcl === CORES_JD.length ? CORES_JD : kcl === 1 ? [CORES_JD[5]!] : Array.from({ length: kcl }, (_, i) => CORES_JD[Math.round((i / (kcl - 1)) * (CORES_JD.length - 1))]!);
  const classeDe = (x: number) => { let c = 0; while (c < cortes.length && x >= cortes[c]!) c++; return c; };
  const cnt = new Array<number>(kcl).fill(0);
  for (let i = 0; i < nv; i++) cnt[classeDe(vals[i]!)]!++;
  const haCel = (m.cellM * m.cellM) / 10000, min = vals[0] ?? 0, max = vals[nv - 1] ?? 0;
  const pico = kcl > 1 && max > 3 * cortes[kcl - 2]!;
  const classes: Classe[] = cores.map((cor, i) => ({ de: i === 0 ? min : cortes[i - 1]!, ate: i === kcl - 1 ? max : cortes[i]!, cor, pct: (cnt[i]! / Math.max(1, nv)) * 100, ha: cnt[i]! * haCel, ...(pico && i === kcl - 1 ? { semTeto: true } : {}) })).reverse();

  // cores no tamanho da grade: 1 pixel por célula
  const pequeno = document.createElement("canvas");
  pequeno.width = nx; pequeno.height = ny;
  const pc = pequeno.getContext("2d")!;
  const id = pc.createImageData(nx, ny);
  const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const;
  const rgb = cores.map(hex), semCor = hex(COR_SEM_DADO);
  const outras = m.camadas.filter((_, i) => i !== idx).map((c) => c.valores);
  let semDado = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const k = y * nx + x, val = v[k]!;
    let c = semCor;
    if (val > 0) c = rgb[classeDe(val)]!;
    else if (outras.some((o) => o[k]! > 0)) semDado++; // a máquina passou (outra camada tem dado) e esta não mediu
    else continue;
    const o = ((ny - 1 - y) * nx + x) * 4; // norte para cima
    id.data[o] = c[0]; id.data[o + 1] = c[1]; id.data[o + 2] = c[2]; id.data[o + 3] = 255;
  }
  pc.putImageData(id, 0, 0);
  return { ...comporMapa(m, pequeno), classes, casas, media: nMedia ? soma / nMedia : null, mini: pequeno.toDataURL("image/png"), ...(semDado * haCel >= 0.05 ? { semDado: semDado * haCel } : {}) };
}

/** Imagem final do mapa: as cores ampliadas sem suavização, o talhão por baixo e o contorno, a escala e o norte por cima. */
function comporMapa(m: MapaOperacao, cores: CanvasImageSource): { dataUrl: string; largura: number; altura: number } {
  const { nx, ny } = m;
  let esc = Math.max(1, Math.min(8, Math.ceil(1800 / Math.max(nx, ny))));
  while (esc > 1 && Math.max(nx, ny) * esc > 3400) esc--;
  const W = nx * esc, H = ny * esc;
  const u = Math.max(8, Math.round(Math.max(W, H) / 110)); // unidade de desenho proporcional ao tamanho da imagem
  const pad = u * 1.2;
  const grande = document.createElement("canvas");
  grande.width = W; grande.height = H;
  const gc = grande.getContext("2d")!;
  // talhão: fundo claro onde a máquina não passou e o contorno por cima
  const [minLon, minLat, , maxLat] = m.bbox;
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180) * 111320, ky = 110574;
  let talhao: Path2D | null = null;
  if (m.contorno?.length && typeof Path2D !== "undefined") {
    talhao = new Path2D();
    for (const anel of m.contorno) {
      anel.forEach((p, i) => { const x = (((p[0]! - minLon) * kx) / m.cellM) * esc, y = H - (((p[1]! - minLat) * ky) / m.cellM) * esc; if (i) talhao!.lineTo(x, y); else talhao!.moveTo(x, y); });
      talhao.closePath();
    }
    gc.fillStyle = "#DDDACA"; gc.fill(talhao, "evenodd");
  }
  gc.imageSmoothingEnabled = false;
  gc.drawImage(cores, 0, 0, W, H);
  if (talhao) { gc.strokeStyle = "#3A3A32"; gc.lineWidth = Math.max(2, u * 0.14); gc.lineJoin = "round"; gc.stroke(talhao); }
  // barra de escala (valor "redondo") e seta do norte, sobre uma base clara para ler em cima do mapa
  const pxPorM = esc / m.cellM;
  const alvoM = W / pxPorM / 5;
  const bonitos = [20, 50, 100, 200, 250, 500, 1000, 2000];
  const escalaM = bonitos.reduce((a, b) => (Math.abs(b - alvoM) < Math.abs(a - alvoM) ? b : a), 100);
  const bw2 = escalaM * pxPorM, by = H - pad, bx = pad;
  const base = (x: number, y: number, w: number, h: number) => { gc.fillStyle = "rgba(241,240,231,.82)"; gc.fillRect(x, y, w, h); };
  base(bx - u * 0.5, by - u * 1.9, bw2 + u, u * 2.6);
  gc.fillStyle = "#222"; gc.fillRect(bx, by, bw2, u * 0.35);
  gc.font = `bold ${Math.round(u * 1.1)}px sans-serif`; gc.textBaseline = "bottom"; gc.textAlign = "left";
  gc.fillText(`${escalaM >= 1000 ? escalaM / 1000 + " km" : escalaM + " m"}`, bx, by - u * 0.25);
  gc.textAlign = "center";
  const nxp = W - pad * 1.5;
  base(nxp - u * 1.1, pad * 0.15, u * 2.2, u * 3.6);
  gc.fillStyle = "#222";
  gc.fillText("N", nxp, pad * 0.6 + u * 3.2);
  gc.beginPath(); gc.moveTo(nxp, pad * 0.4); gc.lineTo(nxp - u * 0.7, pad * 0.4 + u * 2); gc.lineTo(nxp + u * 0.7, pad * 0.4 + u * 2); gc.closePath(); gc.fill();
  return { dataUrl: grande.toDataURL("image/png"), largura: W, altura: H };
}

/**
 * Desenho pequeno do talhão inteiro com a parte trabalhada em verde e a moldura do mapa: mostra onde, no talhão,
 * fica o que o mapa grande enquadra. Só existe quando a operação pegou uma parte do talhão.
 */
export function renderizarLocalizacao(m: MapaOperacao): string | null {
  if (!m.recorte || !m.cobertura || !m.contorno?.length || typeof Path2D === "undefined") return null;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of m.contorno) for (const p of r) { if (p[0]! < a) a = p[0]!; if (p[0]! > c) c = p[0]!; if (p[1]! < b) b = p[1]!; if (p[1]! > d) d = p[1]!; }
  const [minLon, minLat, maxLon, maxLat] = m.bbox;
  a = Math.min(a, minLon); b = Math.min(b, minLat); c = Math.max(c, maxLon); d = Math.max(d, maxLat);
  const kx = Math.cos((((b + d) / 2) * Math.PI) / 180) * 111320, ky = 110574;
  const larg = (c - a) * kx, alt = (d - b) * ky, esc = 520 / Math.max(larg, alt), mg = 8;
  const tela = document.createElement("canvas");
  tela.width = Math.ceil(larg * esc) + 2 * mg; tela.height = Math.ceil(alt * esc) + 2 * mg;
  const g = tela.getContext("2d")!;
  const X = (lon: number) => mg + (lon - a) * kx * esc, Y = (lat: number) => tela.height - mg - (lat - b) * ky * esc;
  const talhao = new Path2D();
  for (const anel of m.contorno) { anel.forEach((p, i) => { if (i) talhao.lineTo(X(p[0]!), Y(p[1]!)); else talhao.moveTo(X(p[0]!), Y(p[1]!)); }); talhao.closePath(); }
  g.fillStyle = "#DDDACA"; g.fill(talhao, "evenodd");
  const bin = atob(m.cobertura), dLon = (maxLon - minLon) / COB, dLat = (maxLat - minLat) / COB;
  g.fillStyle = "#3E5923";
  for (let gy = 0; gy < COB; gy++) for (let gx = 0; gx < COB; gx++) {
    const k = gy * COB + gx;
    if (!(bin.charCodeAt(k >> 3) & (1 << (k & 7)))) continue;
    const x0 = X(minLon + gx * dLon), y1 = Y(minLat + gy * dLat);
    g.fillRect(x0, Y(minLat + (gy + 1) * dLat), X(minLon + (gx + 1) * dLon) - x0 + 0.6, y1 - Y(minLat + (gy + 1) * dLat) + 0.6);
  }
  g.strokeStyle = "#3A3A32"; g.lineWidth = 2.5; g.lineJoin = "round"; g.stroke(talhao);
  g.setLineDash([7, 5]); g.lineWidth = 2; g.strokeStyle = "#222";
  g.strokeRect(X(minLon), Y(maxLat), X(maxLon) - X(minLon), Y(minLat) - Y(maxLat));
  return tela.toDataURL("image/png");
}

// ---------------------------------------------------------------------------------------------
// Mapa guardado (Storage "mapas-operacao") e pedido antecipado à John Deere
// ---------------------------------------------------------------------------------------------

const BUCKET = "mapas-operacao";
const CACHE_V = "v3"; // mude ao alterar fórmulas/visual do mapa: invalida os mapas guardados

type SemImagem = Pick<Imagem, "classes" | "casas" | "media" | "semDado">;
/** Mapa guardado: totais + legenda de cada camada; as imagens são buscadas uma a uma, quando a camada é aberta. */
export interface MapaGuardado { mapa: MapaOperacao; imgs: SemImagem[]; pasta: string }

const blobParaDataUrl = (b: Blob) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(b); });
const resumoDe = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };

/** Operações de um mapa, sem repetir e sempre na mesma ordem: é a lista que identifica o mapa guardado. */
export const ordenarOps = (ops: string[]) => [...new Set(ops)].sort();
/**
 * Pasta do mapa guardado. Começa sempre por uma operação: é por ela que o Storage confere se a pessoa pode ver o mapa.
 * Uma operação só: a pasta dela. Várias (mapa do talhão): uma subpasta com o resumo da lista.
 */
const pastaDe = (ops: string[]) => (ops.length === 1 ? `${ops[0]}/${CACHE_V}` : `${ops[0]}/${CACHE_V}/t${resumoDe(ops.join(","))}`);

/** Lê o mapa guardado destas operações (ou null se não existir / o bucket não estiver disponível). */
export async function lerCache(ops: string[]): Promise<MapaGuardado | null> {
  try {
    const sb = getSupabase();
    if (!sb || !ops.length) return null;
    const { data, error } = await sb.storage.from(BUCKET).download(`${pastaDe(ops)}/meta.json`);
    if (error || !data) return null;
    contarMapa(data.size, false);
    const j = JSON.parse(await data.text()) as { mapa: Omit<MapaOperacao, "camadas"> & { camadas: Omit<Camada, "valores">[] }; imgs: SemImagem[]; pasta: string };
    if (!j.pasta || !j.imgs?.length) return null;
    return { mapa: { ...j.mapa, camadas: j.mapa.camadas.map((c) => ({ ...c, valores: new Float32Array(0) })) }, imgs: j.imgs, pasta: j.pasta };
  } catch {
    return null;
  }
}

/** Imagem de uma camada do mapa guardado: busca as cores (arquivo pequeno) e redesenha o mapa com contorno, escala e norte. */
export async function lerImagemGuardada(ops: string[], g: MapaGuardado, i: number): Promise<Imagem | null> {
  try {
    const sb = getSupabase(), im = g.imgs[i];
    if (!sb || !im) return null;
    const r = await sb.storage.from(BUCKET).download(`${pastaDe(ops)}/${g.pasta}/${i}.png`);
    if (r.error || !r.data) return null;
    contarMapa(r.data.size, false);
    const mini = await blobParaDataUrl(r.data);
    const fig = await new Promise<HTMLImageElement>((ok, no) => { const x = new Image(); x.onload = () => ok(x); x.onerror = () => no(new Error("imagem")); x.src = mini; });
    return { ...im, ...comporMapa(g.mapa, fig), mini };
  } catch {
    return null;
  }
}

/**
 * O mapa guardado ainda vale? Vale enquanto nenhuma das operações dele recebeu ponto mais novo que o último que ele tem.
 * `ultimos`: operação → hora do último ponto que o VAR conhece dela.
 */
export function guardadoVale(g: MapaGuardado, ultimos: Record<string, string | null | undefined>): boolean {
  // mapa de colheita guardado antes de existir o mapa corrigido: refaz uma vez, para ganhar a camada
  if (g.mapa.camadas?.[0]?.chave === PROD && (g.mapa.correcao ?? 0) < VERSAO_CORRIGIDO) return false;
  const geral = g.mapa.stats.fimIso ? Date.parse(g.mapa.stats.fimIso) : NaN;
  if (!Number.isFinite(geral)) return false;
  for (const [op, u] of Object.entries(ultimos)) {
    const ult = u ? Date.parse(u) : NaN;
    if (!Number.isFinite(ult)) continue;
    const doArquivo = g.mapa.fimPorOp?.[op], fim = doArquivo ? Date.parse(doArquivo) : geral;
    if (!(fim >= ult - 180_000)) return false;
  }
  return true;
}

/**
 * Guarda o mapa pronto para as próximas aberturas (de qualquer usuário, em qualquer aparelho).
 * As imagens ficam numa pasta com a hora do último ponto: se o trabalho continuar, o mapa novo vai para outra pasta. Falhas são ignoradas.
 */
export async function gravarCache(ops: string[], m: MapaOperacao, imagem: (i: number) => Imagem): Promise<boolean> {
  try {
    const sb = getSupabase();
    if (!sb || !ops.length || !m.stats.fimIso) return false;
    const base = pastaDe(ops), pasta = m.stats.fimIso.replace(/\D/g, "").slice(0, 14);
    const imgs: SemImagem[] = [];
    for (let i = 0; i < m.camadas.length; i++) {
      await sleep(0);
      const { mini, classes, casas, media, semDado } = imagem(i);
      const blob = await (await fetch(mini)).blob();
      const up = await sb.storage.from(BUCKET).upload(`${base}/${pasta}/${i}.png`, blob, { upsert: true, contentType: "image/png", cacheControl: "31536000" });
      if (up.error) return false;
      imgs.push({ classes, casas, media, ...(semDado ? { semDado } : {}) });
    }
    const mapa = { ...m, camadas: m.camadas.map(({ chave, rotulo, unidade }) => ({ chave, rotulo, unidade })) };
    const up = await sb.storage.from(BUCKET).upload(`${base}/meta.json`, new Blob([JSON.stringify({ mapa, imgs, pasta })], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "30" });
    return !up.error;
  } catch {
    return false;
  }
}

const pedidas = new Set<string>();
/**
 * Pede à John Deere, num pedido só, que prepare os dados destas operações (até 12 por vez), para o mapa abrir
 * sem a espera de geração. Cada operação é pedida uma vez enquanto o VAR estiver aberto.
 */
export function prepararMapas(ops: string[]) {
  const novas = [...new Set(ops)].filter((o) => o && !pedidas.has(o)).slice(0, MAX_OPS);
  if (!novas.length) return;
  novas.forEach((o) => pedidas.add(o));
  void (async () => {
    try {
      const r = await fetch(FN_URL, { method: "POST", headers: { Authorization: `Bearer ${await tokenUsuario()}`, "Content-Type": "application/json" }, body: JSON.stringify({ ops: novas }) });
      await r.body?.cancel();
    } catch { /* o pedido antecipado é só uma otimização */ }
  })();
}
/** Pedido antecipado de uma operação (ex.: ao passar o mouse no botão). */
export const prefetchMapa = (op: string) => prepararMapas([op]);
