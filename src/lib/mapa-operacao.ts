import { Inflate } from "fflate";
import { getSupabase } from "./supabase";

/**
 * Mapa de uma operação a partir do shapefile exportado pela John Deere (Field Operations API).
 * O arquivo chega pela função `jd-mapa` (repassa o ZIP do S3 da John Deere, com autenticação do usuário do Hub).
 * A leitura pesada (≈1 GB de atributos descompactados) roda aqui no navegador, em fluxo, e vira uma grade pequena.
 */

const BASE = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) || "https://smcqpshsighimqceumbc.supabase.co";
const FN_URL = `${BASE}/functions/v1/jd-mapa`;

export type Progresso = (msg: string, pct?: number) => void;

export interface Camada {
  chave: string;
  rotulo: string;
  unidade: string;
  /** média por célula (0 = sem dado) */
  valores: Float32Array;
}

export interface Classe { de: number; ate: number; cor: string; pct: number }

export interface MapaOperacao {
  nx: number; ny: number; cellM: number;
  bbox: [number, number, number, number];
  camadas: Camada[];
  stats: {
    pontos: number; validos: number; descartados: number;
    areaBrutaHa: number; areaCoberturaHa: number; volumeL: number;
    taxaMediaPond: number | null; taxaAlvoPond: number | null; cvPct: number | null;
    dentro5Pct: number | null; dentro10Pct: number | null; dentro20Pct: number | null;
    velMedia: number | null; elevMedia: number | null; combustivelL: number | null;
    temp: number | null; umidade: number | null; deltaT: number | null; condPct: number | null;
    /** Precisão da taxa: % dos pontos com taxa aplicada dentro de ±20 % do alvo. */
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
  if (!t) throw new Error("Sessão expirada — entre novamente no Hub.");
  return t;
}

function pedir(op: string, tk: string, range?: string, signal?: AbortSignal) {
  return fetch(`${FN_URL}?op=${op}`, { headers: { Authorization: `Bearer ${tk}`, ...(range ? { Range: range } : {}) }, signal });
}

async function aguardarPronto(op: string, tk: string, prog: Progresso, signal?: AbortSignal): Promise<number> {
  const t0 = Date.now();
  for (;;) {
    const r = await pedir(op, tk, "bytes=0-0", signal);
    if (r.status === 206 || r.status === 200) {
      const total = Number((r.headers.get("content-range") ?? "").split("/")[1]);
      await r.body?.cancel();
      if (!total) throw new Error("Tamanho do arquivo desconhecido.");
      return total;
    }
    if (r.status === 202) {
      await r.body?.cancel();
      if (Date.now() - t0 > 300_000) throw new Error("A John Deere ainda está gerando o arquivo. Tente de novo em alguns minutos.");
      prog(`Etapa 1 de 3 · a John Deere está preparando o arquivo (${Math.round((Date.now() - t0) / 1000)} s)…`);
      await sleep(6000);
      continue;
    }
    const j = await r.json().catch(() => ({}) as { erro?: string });
    throw new Error((j as { erro?: string }).erro ?? `Erro ${r.status} ao obter o arquivo do mapa.`);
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

const NAO_CAMADA = new Set(["Time", "Heading", "DISTANCE", "SWATHWIDTH", "Product", "SECTIONID", "IsoTime", "Machine", "FUEL", "AIRTEMP", "WINDDRCTN", "WINDSPEED", "HUMIDITY", "SOILTEMP", "DELTAT", "ControlRate"]);

function unidadeLegivel(u?: string): string {
  if (!u) return "";
  const m: Record<string, string> = { "l1ha-1": "l/ha", "kg1ha-1": "kg/ha", "km1hr-1": "km/h", "m": "m", "prcnt": "%", "C": "°C", "ha-1": "/ha", "seeds1ha-1": "sementes/ha", "t1ha-1": "t/ha" };
  if (m[u]) return m[u];
  return u.replace(/(\w+?)1(\w+)-1/, "$1/$2").replace("hr", "h");
}

interface Atributo { Name: string; Unit?: string; Description?: string }

/** Baixa e processa o shapefile da operação. Pode levar de 20 s a alguns minutos (arquivo grande). */
export async function carregarMapa(op: string, prog: Progresso, signal?: AbortSignal): Promise<MapaOperacao> {
  const tk = await tokenUsuario();
  prog("Etapa 1 de 3 · pedindo o arquivo do mapa à John Deere…");
  const total = await aguardarPronto(op, tk, prog, signal);
  prog("Etapa 2 de 3 · lendo o índice do arquivo…", 0.01);
  const ents = await lerDiretorio(op, tk, total, signal);
  const eShp = ents.find((x) => x.nome.toLowerCase().endsWith(".shp"));
  const eDbf = ents.find((x) => x.nome.toLowerCase().endsWith(".dbf"));
  const eMeta = ents.find((x) => x.nome.toLowerCase().endsWith("metadata.json"));
  if (!eShp || !eDbf) throw new Error("O arquivo não traz as camadas de pontos (shp/dbf).");

  let meta: Record<string, unknown> | null = null;
  if (eMeta) {
    try { meta = JSON.parse(new TextDecoder().decode(await lerInteiro(op, tk, eMeta, signal))); } catch { meta = null; }
  }
  const attrs: Record<string, Atributo> = {};
  for (const a of ((meta?.["DataAttributes"] as Atributo[] | undefined) ?? [])) attrs[a.Name] = a;

  prog("Etapa 2 de 3 · baixando as posições dos pontos…", 0.02);
  const shp = await lerInteiro(op, tk, eShp, signal, (p) => prog("Etapa 2 de 3 · baixando as posições dos pontos…", 0.02 + p * 0.1));
  const sv = new DataView(shp.buffer);
  if (sv.getInt32(32, true) !== 1 || (shp.length - 100) % 28 !== 0) throw new Error("Formato do shapefile inesperado (esperado: pontos).");
  const nPts = (shp.length - 100) / 28;
  const [minLon, minLat, maxLon, maxLat] = [sv.getFloat64(36, true), sv.getFloat64(44, true), sv.getFloat64(52, true), sv.getFloat64(60, true)];
  const latC = (minLat + maxLat) / 2;
  const kx = Math.cos((latC * Math.PI) / 180) * 111320, ky = 110574;
  const largM = (maxLon - minLon) * kx, altM = (maxLat - minLat) * ky;
  // cada ponto da máquina tem ~0,5 m (controle por bico): 1 m é a melhor resolução que cabe na memória do navegador
  let cell = 1;
  while ((largM / cell + 1) * (altM / cell + 1) > 4_000_000) cell *= 1.25;
  const nx = Math.floor(largM / cell) + 1, ny = Math.floor(altM / cell) + 1, N = nx * ny;

  // ---- varredura dos atributos em fluxo ----
  const s = await abrirEntrada(op, tk, eDbf, signal);
  const rd = s.getReader();
  let hdr: ReturnType<typeof cabecalhoDbf> | null = null;
  let resto = new Uint8Array(0);
  let i = 0, lido = 0, proxProg = 0;
  let L: { c: Campo; soma: Float32Array }[] = [];
  const cn = new Uint16Array(N);
  let cIso: Campo | undefined, cWs: Campo | undefined, cWd: Campo | undefined, cSky: Campo | undefined;
  let cT: Campo | undefined, cW!: Campo, cD!: Campo, cV: Campo | undefined, cM: Campo | undefined, cEl: Campo | undefined, cFu: Campo | undefined, cAt: Campo | undefined, cHu: Campo | undefined, cDt: Campo | undefined;
  const st = { validos: 0, descartados: 0, areaM2: 0, vol: 0, somaTpond: 0, somaApond: 0, somaA2pond: 0, d5: 0, d10: 0, d20: 0, velS: 0, velN: 0, elS: 0, elN: 0, fuS: 0, atS: 0, atN: 0, huS: 0, huN: 0, dtS: 0, dtN: 0, cN: 0, wsS: 0, wsN: 0, pN: 0, p20: 0 };
  const dec = new TextDecoder();
  const LEN_ISO = 24; // "2026-12-05T18:46:32.600Z"
  const novoMarc = () => ({ iniK: new Uint8Array(LEN_ISO), temIni: false, iniV: 0, iniD: "", fimK: new Uint8Array(LEN_ISO), temFim: false, fimV: 0, fimD: "" });
  const mTemp = novoMarc(), mVento = novoMarc();
  const isoMin = new Uint8Array(LEN_ISO), isoMax = new Uint8Array(LEN_ISO);
  let temIso = false;
  const cmpIso = (b: Uint8Array, o: number, ref: Uint8Array) => { for (let q = 0; q < LEN_ISO; q++) { const x = b[o + q] - ref[q]; if (x !== 0) return x; } return 0; };
  const marcar = (m: ReturnType<typeof novoMarc>, b: Uint8Array, o: number, v: number, dir: string) => {
    if (!m.temIni || cmpIso(b, o, m.iniK) < 0) { m.iniK.set(b.subarray(o, o + LEN_ISO)); m.temIni = true; m.iniV = v; m.iniD = dir; }
    if (!m.temFim || cmpIso(b, o, m.fimK) > 0) { m.fimK.set(b.subarray(o, o + LEN_ISO)); m.temFim = true; m.fimV = v; m.fimD = dir; }
  };
  const lerTxt = (b: Uint8Array, c: Campo, o: number) => { let a = o + c.off, z = a + c.len; while (a < z && (b[a] === 32 || b[a] === 0)) a++; while (z > a && (b[z - 1] === 32 || b[z - 1] === 0)) z--; return z > a ? dec.decode(b.subarray(a, z)) : ""; };
  const moda = (m: Map<string, number>) => { let best: string | null = null, n = 0; for (const [k, v] of m) if (v > n) { best = k; n = v; } return best; };
  const dirCont = new Map<string, number>(), ceuCont = new Map<string, number>();
  const maqN: Record<number, number> = {};

  const processar = (blk: Uint8Array) => {
    let buf = blk;
    if (resto.length) { buf = new Uint8Array(resto.length + blk.length); buf.set(resto); buf.set(blk, resto.length); }
    let p = 0;
    if (!hdr) {
      if (buf.length < 8192) { resto = buf.slice(); return; }
      hdr = cabecalhoDbf(buf);
      p = hdr.hdr;
      const f = (n: string) => hdr!.campos.find((c) => c.nome === n);
      cT = f("TargetRate"); cW = f("SWATHWIDTH")!; cD = f("DISTANCE")!; cV = f("VEHICLSPEED"); cM = f("Machine"); cEl = f("Elevation"); cFu = f("FUEL");
      cAt = f("AIRTEMP"); cHu = f("HUMIDITY"); cDt = f("DELTAT");
      cIso = f("IsoTime"); cWs = f("WINDSPEED"); cWd = f("WINDDRCTN"); cSky = f("SKYCNDTN");
      if (cIso && cIso.len < LEN_ISO) cIso = undefined;
      if (!cW || !cD) throw new Error("Atributos de largura/distância ausentes no arquivo.");
      const cands = hdr.campos.filter((c) => c.tipo === "N" && !NAO_CAMADA.has(c.nome));
      const prio = (c: Campo) => (c.nome === "AppliedRate" ? 0 : /yield|prod|rend/i.test(c.nome) ? 1 : /moist|umid/i.test(c.nome) ? 3 : c.nome === "TargetRate" ? 4 : c.nome === "VEHICLSPEED" ? 5 : c.nome === "Elevation" ? 6 : 2);
      L = cands.sort((a, b) => prio(a) - prio(b)).slice(0, 6).map((c) => ({ c, soma: new Float32Array(N) }));
      if (!L.length) throw new Error("Nenhum atributo numérico para mapear.");
    }
    const tam = hdr!.tam;
    const principal = L[0].c;
    const ehTaxa = principal.nome === "AppliedRate" && !!cT;
    while (p + tam <= buf.length && i < nPts) {
      const w = num(buf, p + cW.off, cW.len), d = num(buf, p + cD.off, cD.len);
      const vp = num(buf, p + principal.off, principal.len);
      const t = cT ? num(buf, p + cT.off, cT.len) : 0;
      if (ehTaxa && vp > 0 && w > 0 && t > 0) { st.pN++; if (Math.abs(vp - t) / t <= 0.2) st.p20++; }
      if (vp <= 0 || w <= 0 || (ehTaxa && (t > 0 ? vp > 5 * t : vp > 2000))) st.descartados++;
      else {
        st.validos++;
        const ar = w * d;
        st.areaM2 += ar;
        if (ehTaxa) {
          st.vol += (vp * ar) / 10000; st.somaApond += vp * ar; st.somaTpond += t * ar; st.somaA2pond += vp * vp * ar;
          if (t > 0) { const e = Math.abs(vp - t) / t; if (e <= 0.05) st.d5 += ar; if (e <= 0.1) st.d10 += ar; if (e <= 0.2) st.d20 += ar; }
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
        }
        if (cAt) { const v = num(buf, p + cAt.off, cAt.len); if (v !== 0) { st.atS += v; st.atN++; if (oIso >= 0) marcar(mTemp, buf, oIso, v, ""); } }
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
        if (cM) { const m = num(buf, p + cM.off, cM.len); maqN[m] = (maqN[m] ?? 0) + 1; }
        const o = 100 + i * 28;
        const lon = sv.getFloat64(o + 12, true), lat = sv.getFloat64(o + 20, true);
        const ix = Math.min(nx - 1, Math.max(0, Math.floor(((lon - minLon) * kx) / cell))), iy = Math.min(ny - 1, Math.max(0, Math.floor(((lat - minLat) * ky) / cell)));
        const k = iy * nx + ix;
        let usou = false;
        for (let j = 0; j < L.length; j++) {
          const c = L[j].c;
          const v = j === 0 ? vp : num(buf, p + c.off, c.len);
          if (v > 0) { L[j].soma[k] += v; usou = true; }
        }
        if (usou && cn[k] < 65535) cn[k]++;
      }
      i++; p += tam;
    }
    resto = buf.slice(p);
  };

  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    processar(value);
    lido += value.length;
    if (lido >= proxProg) {
      const f = Math.min(1, lido / eDbf.desc);
      prog(`Etapa 3 de 3 · baixando e processando os pontos: ${Math.round(f * 100)} % (${Math.round(lido / 1048576)} de ${Math.round(eDbf.desc / 1048576)} MB)`, 0.12 + f * 0.85);
      proxProg = lido + 32 * 1048576;
      await sleep(0); // devolve o controle ao navegador para a tela não travar
    }
  }
  if (!hdr || !L.length) throw new Error("Arquivo de atributos vazio.");

  // ---- grade final ----
  const camadas: Camada[] = L.map(({ c, soma }) => {
    const v = soma; // média por célula, no próprio vetor (economiza memória)
    for (let k = 0; k < N; k++) v[k] = cn[k] ? soma[k] / cn[k] : 0;
    const a = attrs[c.nome];
    return { chave: c.nome, rotulo: a?.Description ?? c.nome, unidade: unidadeLegivel(a?.Unit), valores: v };
  });
  // nomes mais amigáveis para os campos conhecidos
  for (const c of camadas) {
    if (c.chave === "AppliedRate") c.rotulo = "Taxa aplicada";
    else if (c.chave === "TargetRate") c.rotulo = "Taxa alvo";
    else if (c.chave === "VEHICLSPEED") c.rotulo = "Velocidade";
    else if (c.chave === "Elevation") c.rotulo = "Elevação";
  }
  let cob = 0;
  for (let k = 0; k < N; k++) if (cn[k]) cob++;

  const usoMaq = (meta?.["MachineUsage"] as Record<string, { MachineName?: string; MachineSerial?: string; OperatorName?: string }> | undefined) ?? {};
  const maquinas = Object.entries(maqN).map(([id, n]) => ({
    id, pontos: n, nome: usoMaq[id]?.MachineName ?? `Máquina ${id}`, serie: usoMaq[id]?.MachineSerial ?? "", operador: (usoMaq[id]?.OperatorName ?? "").trim(),
  }));
  const prods = (meta?.["Products"] as { ProductName?: string }[] | undefined) ?? [];
  const temTaxa = st.areaM2 > 0 && L[0].c.nome === "AppliedRate";
  const taxaMed = temTaxa ? st.somaApond / st.areaM2 : null;
  const dp = temTaxa && taxaMed != null ? Math.sqrt(Math.max(0, st.somaA2pond / st.areaM2 - taxaMed * taxaMed)) : null;
  return {
    nx, ny, cellM: cell, bbox: [minLon, minLat, maxLon, maxLat], camadas, maquinas, meta,
    produto: prods.map((p) => p.ProductName).filter(Boolean).join(", "),
    stats: {
      pontos: nPts, validos: st.validos, descartados: st.descartados,
      areaBrutaHa: st.areaM2 / 10000, areaCoberturaHa: (cob * cell * cell) / 10000, volumeL: st.vol,
      taxaMediaPond: taxaMed, taxaAlvoPond: temTaxa ? st.somaTpond / st.areaM2 : null, cvPct: taxaMed && dp != null ? (dp / taxaMed) * 100 : null,
      dentro5Pct: temTaxa ? (st.d5 / st.areaM2) * 100 : null, dentro10Pct: temTaxa ? (st.d10 / st.areaM2) * 100 : null, dentro20Pct: temTaxa ? (st.d20 / st.areaM2) * 100 : null,
      velMedia: st.velN ? st.velS / st.velN : null, elevMedia: st.elN ? st.elS / st.elN : null, combustivelL: cFu ? st.fuS : null,
      temp: st.atN ? st.atS / st.atN : null, umidade: st.huN ? st.huS / st.huN : null, deltaT: st.dtN ? st.dtS / st.dtN : null,
      condPct: st.cN ? (Math.max(st.atN, st.huN) / st.cN) * 100 : null,
      precisaoPct: temTaxa && st.pN ? (st.p20 / st.pN) * 100 : null,
      inicioIso: temIso ? dec.decode(isoMin) : null, fimIso: temIso ? dec.decode(isoMax) : null,
      tempIni: mTemp.temIni ? mTemp.iniV : null, tempFim: mTemp.temFim ? mTemp.fimV : null,
      ventoMedia: st.wsN ? st.wsS / st.wsN : null, ventoDir: moda(dirCont),
      ventoIni: mVento.temIni ? { vel: mVento.iniV, dir: mVento.iniD } : null, ventoFim: mVento.temFim ? { vel: mVento.fimV, dir: mVento.fimD } : null,
      ceu: moda(ceuCont),
    },
  };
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

export interface Imagem { dataUrl: string; largura: number; altura: number; classes: Classe[] }

/** Desenha uma camada (alta resolução) e devolve PNG + classes da legenda (do maior para o menor valor). */
export function renderizarCamada(m: MapaOperacao, idx: number, nClasses = 7): Imagem {
  const cam = m.camadas[idx];
  const { nx, ny } = m;
  const v = Float32Array.from(cam.valores);
  // preenche buracos pequenos (células vazias cercadas) para não "furar" as faixas entre passadas
  for (let rodada = 0; rodada < 2; rodada++) {
    const cop = Float32Array.from(v);
    for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const k = y * nx + x;
      if (cop[k] > 0) continue;
      let s = 0, c = 0;
      for (const kk of [k - 1, k + 1, k - nx, k + nx]) if (cop[kk] > 0) { s += cop[kk]; c++; }
      if (c >= 3) v[k] = s / c;
    }
  }
  // histograma (peso = nº de células ≈ área) entre mínimo e percentil 99,9
  let nv = 0;
  for (let k = 0; k < v.length; k++) if (v[k] > 0) nv++;
  const vals = new Float32Array(nv);
  { let q = 0; for (let k = 0; k < v.length; k++) if (v[k] > 0) vals[q++] = v[k]; }
  vals.sort();
  const lo = vals[0] ?? 0, hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.999))] ?? 1;
  const NB = 160, bw = (hi - lo) / NB || 1;
  const hist = new Array(NB).fill(0), centro = Array.from({ length: NB }, (_, b) => lo + (b + 0.5) * bw);
  for (const x of vals) hist[Math.min(NB - 1, Math.max(0, Math.floor((x - lo) / bw)))]++;
  const ocupados = hist.map((h, b) => ({ h, c: centro[b] })).filter((x) => x.h > 0);
  const kcl = Math.min(nClasses, Math.max(1, ocupados.length));
  const limites = jenks(ocupados.map((x) => x.c), ocupados.map((x) => x.h), kcl);
  // limites inferiores reais (início do bin do primeiro valor de cada classe)
  const inferior = limites.map((c, i) => (i === 0 ? 0 : Math.max(lo, c - bw / 2)));
  const cores = kcl === CORES_JD.length ? CORES_JD : Array.from({ length: kcl }, (_, i) => CORES_JD[Math.round((i / Math.max(1, kcl - 1)) * (CORES_JD.length - 1))]);
  const classeDe = (x: number) => { let c = 0; for (let i = 1; i < kcl; i++) if (x >= inferior[i]) c = i; return c; };
  const cnt = new Array(kcl).fill(0);
  for (const x of vals) cnt[classeDe(x)]++;
  const classes: Classe[] = inferior.map((de, i) => ({ de, ate: i + 1 < kcl ? inferior[i + 1] : Math.max(vals[vals.length - 1] ?? de, de), cor: cores[i], pct: (cnt[i] / Math.max(1, vals.length)) * 100 })).reverse();

  // imagem: 1 pixel por célula, ampliada sem suavização
  const esc = Math.max(1, Math.min(8, Math.floor(3200 / Math.max(nx, ny))));
  const pequeno = document.createElement("canvas");
  pequeno.width = nx; pequeno.height = ny;
  const pc = pequeno.getContext("2d")!;
  const id = pc.createImageData(nx, ny);
  const rgb = cores.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const val = v[y * nx + x];
    if (val <= 0) continue;
    const c = rgb[classeDe(val)];
    const o = ((ny - 1 - y) * nx + x) * 4; // norte para cima
    id.data[o] = c[0]; id.data[o + 1] = c[1]; id.data[o + 2] = c[2]; id.data[o + 3] = 255;
  }
  pc.putImageData(id, 0, 0);
  const W = nx * esc, H = ny * esc;
  const u = Math.max(8, Math.round(Math.max(W, H) / 110)); // unidade de desenho proporcional ao tamanho da imagem
  const pad = u * 1.2;
  const grande = document.createElement("canvas");
  grande.width = W; grande.height = H;
  const gc = grande.getContext("2d")!;
  gc.imageSmoothingEnabled = false;
  gc.drawImage(pequeno, 0, 0, W, H);
  // barra de escala (valor "redondo") e seta do norte
  const pxPorM = esc / m.cellM;
  const alvoM = W / pxPorM / 5;
  const bonitos = [20, 50, 100, 200, 250, 500, 1000, 2000];
  const escalaM = bonitos.reduce((a, b) => (Math.abs(b - alvoM) < Math.abs(a - alvoM) ? b : a), 100);
  const bw2 = escalaM * pxPorM, by = H - pad, bx = pad;
  gc.fillStyle = "#222"; gc.fillRect(bx, by, bw2, u * 0.35);
  gc.font = `bold ${Math.round(u * 1.1)}px sans-serif`; gc.textBaseline = "bottom"; gc.textAlign = "left";
  gc.fillText(`${escalaM >= 1000 ? escalaM / 1000 + " km" : escalaM + " m"}`, bx, by - u * 0.25);
  gc.textAlign = "center";
  const nxp = W - pad * 1.5;
  gc.fillText("N", nxp, pad * 0.6 + u * 3.2);
  gc.beginPath(); gc.moveTo(nxp, pad * 0.4); gc.lineTo(nxp - u * 0.7, pad * 0.4 + u * 2); gc.lineTo(nxp + u * 0.7, pad * 0.4 + u * 2); gc.closePath(); gc.fill();
  return { dataUrl: grande.toDataURL("image/png"), largura: W, altura: H, classes };
}

// ---------------------------------------------------------------------------------------------
// Pré-pedido à John Deere e cache do mapa pronto (Storage "mapas-operacao")
// ---------------------------------------------------------------------------------------------

const BUCKET = "mapas-operacao";
const CACHE_V = "v1"; // mude ao alterar fórmulas/visual do mapa: invalida os mapas guardados
const vistos = new Set<string>();

/** Mapa guardado: stats + imagens já desenhadas (sem a grade de valores). */
export interface MapaEmCache { mapa: MapaOperacao; imagens: Imagem[] }

const blobParaDataUrl = (b: Blob) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(b); });

/** Lê o mapa guardado desta operação (ou null se não existir / o bucket não estiver disponível). */
export async function lerCache(op: string): Promise<MapaEmCache | null> {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    const { data, error } = await sb.storage.from(BUCKET).download(`${op}/${CACHE_V}/meta.json`);
    if (error || !data) return null;
    const j = JSON.parse(await data.text()) as { mapa: Omit<MapaOperacao, "camadas"> & { camadas: Omit<Camada, "valores">[] }; imgs: { largura: number; altura: number; classes: Classe[] }[] };
    const imagens = await Promise.all(j.imgs.map(async (im, i) => {
      const r = await sb.storage.from(BUCKET).download(`${op}/${CACHE_V}/${i}.png`);
      if (r.error || !r.data) throw new Error("imagem ausente");
      return { dataUrl: await blobParaDataUrl(r.data), largura: im.largura, altura: im.altura, classes: im.classes };
    }));
    return { mapa: { ...j.mapa, camadas: j.mapa.camadas.map((c) => ({ ...c, valores: new Float32Array(0) })) }, imagens };
  } catch {
    return null;
  }
}

/**
 * Guarda o mapa pronto para as próximas aberturas (de qualquer usuário). Só guarda operações já encerradas
 * (último ponto com mais de 12 h), para não congelar um mapa parcial. Falhas são ignoradas.
 */
export async function gravarCache(op: string, m: MapaOperacao): Promise<boolean> {
  try {
    const sb = getSupabase();
    const fim = m.stats.fimIso ? Date.parse(m.stats.fimIso) : NaN;
    if (!sb || !Number.isFinite(fim) || Date.now() - fim < 12 * 3600_000) return false;
    const imgs: { largura: number; altura: number; classes: Classe[] }[] = [];
    for (let i = 0; i < m.camadas.length; i++) {
      await sleep(0);
      const im = renderizarCamada(m, i);
      const blob = await (await fetch(im.dataUrl)).blob();
      const up = await sb.storage.from(BUCKET).upload(`${op}/${CACHE_V}/${i}.png`, blob, { upsert: true, contentType: "image/png" });
      if (up.error) return false;
      imgs.push({ largura: im.largura, altura: im.altura, classes: im.classes });
    }
    const mapa = { ...m, camadas: m.camadas.map(({ chave, rotulo, unidade }) => ({ chave, rotulo, unidade })) };
    const up = await sb.storage.from(BUCKET).upload(`${op}/${CACHE_V}/meta.json`, new Blob([JSON.stringify({ mapa, imgs })], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    return !up.error;
  } catch {
    return false;
  }
}

/** Faz o pedido à John Deere antecipadamente (ex.: ao passar o mouse no botão), uma vez por operação, se não houver mapa guardado. */
export function prefetchMapa(op: string) {
  if (vistos.has(op)) return;
  vistos.add(op);
  void (async () => {
    try {
      const sb = getSupabase();
      if (sb) {
        const { data } = await sb.storage.from(BUCKET).download(`${op}/${CACHE_V}/meta.json`);
        if (data) return;
      }
      const r = await pedir(op, await tokenUsuario(), "bytes=0-0");
      await r.body?.cancel();
    } catch { /* o pré-pedido é só uma otimização */ }
  })();
}
