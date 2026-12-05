import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, startOfWeek, subWeeks } from "date-fns";
import { listRelatorioMaquinas, type MaqRel } from "@/lib/relatorio";
import { listDiesel, precoNaData } from "@/lib/diesel";

const FAZ: Record<string, string> = { AL: "Faz Aliança", CR: "Faz Cristalina", MJ: "Faz Maria José", SM: "Faz Santa Maria", UI: "Faz Uirapuru", VS: "Faz Vale do Sol" };
const ORDEM = ["AL", "CR", "MJ", "SM", "UI", "VS", ""];
const C = { verde: "#3E5923", oliva: "#A0C64B", marrom: "#6D4B16", mostarda: "#E1B75A", preto: "#222222", alabaster: "#F1F0E7" };
const PADRAO = 70;

const f = (v: number | null | undefined, d = 2) =>
  v == null || !isFinite(v) ? "-" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const br = (iso: string) => iso.split("-").reverse().join("/");
const num = (v: number | null) => v ?? 0;

type Calc = MaqRel & { ha: number; ef: number | null; lha: number | null; rs: number | null; ut: number | null; pT: number | null; pTr: number | null; pO: number | null; temDados: boolean };

function Page({ children, titulo, sub, ini, fim, diesel }: { children: React.ReactNode; titulo: string; sub: string; ini: string; fim: string; diesel: number }) {
  const ano = new Date(fim + "T12:00:00");
  const a = ano.getMonth() >= 8 ? ano.getFullYear() : ano.getFullYear() - 1;
  return (
    <section className="rel-page">
      <header className="rel-head">
        <img src="/gms-logo.png" alt="GMS Agronegócios" style={{ height: 38 }} />
        <div style={{ flex: 1, marginLeft: 14 }}>
          <div className="rel-title">PULVERIZAÇÃO E ADUBAÇÃO {a}/{a + 1}</div>
          <div className="rel-sub">{sub}</div>
        </div>
        <div className="rel-meta"><span>Início do período</span><b>{br(ini)}</b></div>
        <div className="rel-meta"><span>Fim do período</span><b>{br(fim)}</b></div>
        <div className="rel-meta"><span>Diesel</span><b>R$ {f(diesel)}</b></div>
      </header>
      {children}
      <footer className="rel-foot">
        Lembrando: os dados vêm do Operations Center e podem apresentar pequenas divergências em relação aos apontamentos de campo. Mecanização Agrícola GMS
        <br />{titulo}
      </footer>
    </section>
  );
}

function Resumo({ g, label, sub, c, diesel, metodoEst }: { g: Calc[]; label: string; sub: string; c: { ha: number; horas: number; ef: number | null; vel: number | null; lha: number | null; rs: number | null; dieselSem: number; ut: number | null; trab: number; sem: number }; diesel: number; metodoEst: boolean }) {
  const com = g.filter((m) => m.temDados);
  const melhorUt = [...com].filter((m) => m.ut != null).sort((a, b) => (b.ut ?? 0) - (a.ut ?? 0))[0];
  const melhorEf = [...com].filter((m) => m.ef != null).sort((a, b) => (b.ef ?? 0) - (a.ef ?? 0))[0];
  const melhorRs = [...com].filter((m) => m.rs != null).sort((a, b) => (a.rs ?? 0) - (b.rs ?? 0))[0];
  return (
    <div className="rel-card">
      <div><b className="rel-grp">{label}</b> <span className="rel-muted">{sub}</span></div>
      <div className="rel-big">{f(c.ha, 0)} <small>ha {metodoEst ? "estimados" : "medidos"} na semana</small></div>
      <div className="rel-kpis">
        {[["Horas trabalhadas", `${f(c.horas, 0)} h`], ["Ef. operacional média", `${f(c.ef)} ha/h`], ["Custo por hectare", `R$ ${f(c.rs)}`],
          ["Velocidade média", `${f(c.vel)} km/h`], ["Consumo de diesel", `${f(c.lha)} l/ha`], ["Diesel na semana", `R$ ${f(c.dieselSem, 0)}`]].map(([k, v]) => (
          <div key={k}><div className="rel-k">{k}</div><div className="rel-v">{v}</div></div>
        ))}
      </div>
      <div className="rel-k" style={{ marginTop: 10 }}>Utilização das máquinas que trabalharam</div>
      <div className="rel-bar"><div style={{ width: `${Math.min(c.ut ?? 0, 100)}%`, background: C.oliva }} /><i style={{ left: `${PADRAO}%` }} /></div>
      <div className="rel-k" style={{ display: "flex", justifyContent: "space-between" }}><span>Padrão GMS: {PADRAO}%</span><span>{c.trab} trabalhando · {c.sem} sem dados</span></div>
      <div className="rel-grp" style={{ marginTop: 10, fontSize: 11 }}>CAMPEÕES DE EFICIÊNCIA</div>
      <div className="rel-champs">
        {[["Melhor utilização do motor", melhorUt?.maquina, melhorUt?.ut != null ? `${f(melhorUt.ut, 1)}% trabalhando` : "sem dados de utilização"],
          ["Maior ef. operacional", melhorEf?.maquina, melhorEf?.ef != null ? `${f(melhorEf.ef)} ha/h` : ""],
          ["Menor custo por hectare", melhorRs?.maquina, melhorRs?.rs != null ? `R$ ${f(melhorRs.rs)}/ha` : ""]].map(([k, m, v]) => (
          <div key={k as string}><div className="rel-k">{k}</div><b>{m ?? "-"}</b><div className="rel-k">{v}</div></div>
        ))}
      </div>
    </div>
  );
}

export function RelatorioMaquinas() {
  const seg = startOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 });
  const [ini, setIni] = useState(format(seg, "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(addDays(seg, 6), "yyyy-MM-dd"));
  const [manual, setManual] = useState<number | null>(null);
  const dz = useQuery({ queryKey: ["diesel"], queryFn: listDiesel });
  const precoCad = precoNaData(dz.data ?? [], fim);
  const diesel = manual ?? precoCad ?? 0;
  const [estimada, setEstimada] = useState(false);
  const q = useQuery({ queryKey: ["rel-maquinas", ini, fim], queryFn: () => listRelatorioMaquinas(ini, fim) });

  const calc = useMemo<Calc[]>(() => {
    return (q.data ?? []).map((m) => {
      const ha = num(estimada ? m.haEst : m.haMed);
      const temDados = ha > 0 && num(m.horas) > 0;
      const lha = temDados && m.litros != null ? m.litros / ha : null;
      const ut = m.hTot && m.hTot > 0 ? (100 * num(m.hTrab)) / m.hTot : null;
      const pT = ut;
      const pO = m.hTot && m.hTot > 0 ? (100 * num(m.hOc)) / m.hTot : null;
      const pTr = pT != null && pO != null ? Math.max(100 - pT - pO, 0) : null;
      return { ...m, ha, temDados, ef: temDados ? ha / num(m.horas) : null, lha, rs: lha != null ? lha * diesel : null, ut, pT, pTr, pO };
    });
  }, [q.data, estimada, diesel]);

  const tot = (g: Calc[]) => {
    const com = g.filter((m) => m.temDados);
    const ha = com.reduce((s, m) => s + m.ha, 0);
    const horas = com.reduce((s, m) => s + num(m.horas), 0);
    const litros = com.reduce((s, m) => s + num(m.litros), 0);
    const vel = horas > 0 ? com.reduce((s, m) => s + num(m.vel) * num(m.horas), 0) / horas : null;
    const hT = com.reduce((s, m) => s + num(m.hTot), 0);
    const hW = com.reduce((s, m) => s + (m.hTot ? num(m.hTrab) : 0), 0);
    const lha = ha > 0 ? litros / ha : null;
    return { ha, horas, ef: horas > 0 ? ha / horas : null, vel, lha, rs: lha != null ? lha * diesel : null, dieselSem: litros * diesel, ut: hT > 0 ? (100 * hW) / hT : null, trab: com.length, sem: g.length - com.length };
  };
  const pv = calc.filter((m) => m.grupo === "PULVERIZADOR");
  const dist = calc.filter((m) => m.grupo === "DISTRIBUIDOR");
  const tPv = tot(pv), tDi = tot(dist);
  const fazendas = ORDEM.filter((z) => calc.some((m) => m.fazenda === z));

  const porFaz = (g: Calc[], z: string) => {
    const l = g.filter((m) => m.fazenda === z);
    return { l, t: tot(l) };
  };

  const Tabela = ({ g, titulo }: { g: Calc[]; titulo: string }) => (
    <div>
      <div className="rel-sec"><b>Resumo operacional</b> <span className="rel-muted">médias só das máquinas que trabalharam, ponderadas pelas horas</span></div>
      <table className="rel-tab">
        <thead><tr><th style={{ textAlign: "left" }}>Fazenda / máquina</th><th>Área ({estimada ? "est." : "med."}) (ha)</th><th>Vel. (km/h)</th><th>Ef. (ha/h)</th><th>Consumo (l/ha)</th><th>R$/ha</th></tr></thead>
        <tbody>
          {fazendas.map((z) => {
            const { l, t } = porFaz(g, z);
            if (!l.length) return null;
            return [
              <tr key={z + "h"} className="rel-fz"><td>{z ? FAZ[z] : "Sem fazenda"}</td><td>{f(t.ha)}</td><td>{f(t.vel)}</td><td>{f(t.ef)}</td><td>{f(t.lha)}</td><td>{f(t.rs)}</td></tr>,
              ...l.map((m) => m.temDados ? (
                <tr key={m.serial}><td style={{ paddingLeft: 14 }}>{m.maquina}</td><td>{f(m.ha)}</td><td>{f(m.vel)}</td><td>{f(m.ef)}</td><td>{f(m.lha)}</td><td>{f(m.rs)}</td></tr>
              ) : (
                <tr key={m.serial}><td style={{ paddingLeft: 14 }}>{m.maquina}</td><td colSpan={5} className="rel-muted"><i>Sem dados no período</i></td></tr>
              )),
            ];
          })}
          <tr className="rel-tot"><td>Total</td><td>{f(tot(g).ha)}</td><td>{f(tot(g).vel)}</td><td>{f(tot(g).ef)}</td><td>{f(tot(g).lha)}</td><td>{f(tot(g).rs)}</td></tr>
        </tbody>
      </table>
      <span style={{ display: "none" }}>{titulo}</span>
    </div>
  );

  const Util = ({ g }: { g: Calc[] }) => {
    const l = g.filter((m) => m.ut != null && m.pO != null).sort((a, b) => (b.ut ?? 0) - (a.ut ?? 0));
    return (
      <div>
        <div className="rel-sec"><b>Utilização da máquina</b> <span className="rel-muted">linha tracejada no padrão GMS de {PADRAO}% trabalhando</span></div>
        {l.length === 0 && <p className="rel-muted" style={{ fontSize: 11 }}>Sem dados de utilização do motor no período (horas totais de motor ainda não disponíveis para estas datas).</p>}
        {l.map((m) => (
          <div key={m.serial} className="rel-ub">
            <span className="rel-ul">{m.fazenda || "--"} <b>{m.maquina}</b></span>
            <div className="rel-ubar">
              <div style={{ width: `${m.pT}%`, background: C.oliva }}>{f(m.pT, 1)}%</div>
              <div style={{ width: `${m.pTr}%`, background: C.marrom, color: "#fff" }}>{f(m.pTr, 1)}%</div>
              <div style={{ width: `${m.pO}%`, background: C.mostarda }}>{f(m.pO, 1)}%</div>
              <i style={{ left: `${PADRAO}%` }} />
            </div>
          </div>
        ))}
        <div className="rel-leg"><span><i style={{ background: C.oliva }} />Trabalhando</span><span><i style={{ background: C.marrom }} />Transporte</span><span><i style={{ background: C.mostarda }} />Ocioso</span></div>
      </div>
    );
  };

  const props = { ini, fim, diesel };
  return (
    <div>
      <style>{CSS}</style>
      <div className="rel-ctrl">
        <label>De <input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
        <label>Até <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        <label>Diesel R$/l (cadastro: {f(precoCad)}) <input type="number" step="0.01" value={diesel} onChange={(e) => setManual(Number(e.target.value) || 0)} style={{ width: 70 }} /></label>
        {manual != null && <button onClick={() => setManual(null)}>Usar preço do cadastro</button>}
        <label><input type="checkbox" checked={estimada} onChange={(e) => setEstimada(e.target.checked)} /> Área estimada (horas × velocidade × 30,6 m)</label>
        <button onClick={() => window.print()}>Imprimir / salvar PDF</button>
      </div>
      {q.isLoading && <p>Carregando…</p>}
      {q.error && <p style={{ color: "#c00" }}>Erro: {(q.error as Error).message}</p>}
      <div className="rel-scroll">
        <div className="rel-print">
          <Page {...props} sub="Resumo operacional da semana" titulo="Página 1 de 3">
            <div className="rel-two">
              <Resumo g={pv} label="PULVERIZADORES" sub="Pulverização" c={tPv} diesel={diesel} metodoEst={estimada} />
              <Resumo g={dist} label="DISTRIBUIDORES" sub="Adubação" c={tDi} diesel={diesel} metodoEst={estimada} />
            </div>
            <table className="rel-tab" style={{ marginTop: 14 }}>
              <thead>
                <tr><th rowSpan={2} style={{ textAlign: "left" }}>Fazenda</th><th colSpan={3}>Pulverizadores</th><th colSpan={3}>Distribuidores</th></tr>
                <tr><th>Área (ha)</th><th>R$/ha</th><th>Máq. trab.</th><th>Área (ha)</th><th>R$/ha</th><th>Máq. trab.</th></tr>
              </thead>
              <tbody>
                {fazendas.map((z) => {
                  const a = porFaz(pv, z), b = porFaz(dist, z);
                  return (
                    <tr key={z}><td>{z ? FAZ[z] : "Sem fazenda"}</td>
                      <td>{f(a.t.ha, 0)}</td><td>{f(a.t.rs)}</td><td>{a.t.trab}/{a.l.length}</td>
                      <td>{f(b.t.ha, 0)}</td><td>{f(b.t.rs)}</td><td>{b.t.trab}/{b.l.length}</td></tr>
                  );
                })}
                <tr className="rel-tot"><td>Total</td><td>{f(tPv.ha, 0)}</td><td>{f(tPv.rs)}</td><td>{tPv.trab}/{pv.length}</td><td>{f(tDi.ha, 0)}</td><td>{f(tDi.rs)}</td><td>{tDi.trab}/{dist.length}</td></tr>
              </tbody>
            </table>
          </Page>
          <Page {...props} sub="Pulverizadores — Pulverização" titulo="Página 2 de 3">
            <div className="rel-two"><Tabela g={pv} titulo="pv" /><Util g={pv} /></div>
          </Page>
          <Page {...props} sub="Distribuidores — Adubação" titulo="Página 3 de 3">
            <div className="rel-two"><Tabela g={dist} titulo="di" /><Util g={dist} /></div>
          </Page>
        </div>
      </div>
    </div>
  );
}

const CSS = `
.rel-ctrl{display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:13px;margin-bottom:12px}
.rel-ctrl input{border:1px solid #ccc;border-radius:4px;padding:2px 6px}
.rel-ctrl button{background:#3E5923;color:#F1F0E7;border-radius:6px;padding:6px 12px}
.rel-scroll{overflow-x:auto;background:#ddd;padding:10px}
.rel-print{width:297mm;font-family:Outfit,Gilroy,Montserrat,Arial,sans-serif;color:#222}
.rel-page{width:297mm;height:210mm;box-sizing:border-box;padding:9mm 10mm;background:#fff;margin-bottom:10px;position:relative;overflow:hidden;page-break-after:always;break-after:page}
.rel-head{display:flex;align-items:flex-start;gap:14px;margin-bottom:10px}
.rel-title{font-size:21px;font-weight:800;color:#3E5923;line-height:1.1}
.rel-sub{font-size:12px;color:#444}
.rel-meta{text-align:right;font-size:9px;color:#666;display:flex;flex-direction:column}
.rel-meta b{font-size:13px;color:#222}
.rel-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.rel-card{border:1px solid #ddd;border-radius:10px;padding:10px 12px;background:#faf9f4}
.rel-grp{color:#3E5923;font-weight:800;font-size:12px}
.rel-muted{color:#777;font-size:10px}
.rel-big{font-size:34px;font-weight:800;margin:6px 0}
.rel-big small{font-size:12px;font-weight:400}
.rel-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 10px;border-top:1px solid #e3e0d3;padding-top:6px}
.rel-k{font-size:8.5px;color:#777}
.rel-v{font-size:14px;font-weight:700}
.rel-bar{position:relative;height:9px;background:#dedbcc;border-radius:5px;margin:4px 0}
.rel-bar>div{height:9px;border-radius:5px}
.rel-bar>i,.rel-ubar>i{position:absolute;top:-3px;bottom:-3px;border-left:1.5px dashed #222}
.rel-champs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:4px}
.rel-champs>div{border:1px solid #cfd8a8;background:#f4f7e6;border-radius:6px;padding:4px 6px;font-size:11px}
.rel-tab{width:100%;border-collapse:collapse;font-size:9.5px}
.rel-tab th{background:#3E5923;color:#fff;font-weight:600;padding:4px 6px;text-align:right}
.rel-tab td{padding:3px 6px;text-align:right;border-bottom:1px solid #eee}
.rel-tab td:first-child{text-align:left}
.rel-fz td{font-weight:700;background:#f1f0e7}
.rel-tot td{font-weight:800;border-top:2px solid #3E5923}
.rel-sec{font-size:12px;margin-bottom:5px}
.rel-ub{display:flex;align-items:center;margin:3px 0;font-size:9px}
.rel-ul{width:130px;flex:none}
.rel-ubar{position:relative;display:flex;flex:1;height:14px;border-radius:3px}
.rel-ubar>div{font-size:8px;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap}
.rel-leg{display:flex;gap:14px;font-size:9px;margin-top:8px}
.rel-leg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
.rel-foot{position:absolute;left:10mm;right:10mm;bottom:6mm;font-size:8px;color:#777}
@media print{
 @page{size:A4 landscape;margin:0}
 body *{visibility:hidden!important}
 .rel-print,.rel-print *{visibility:visible!important}
 .rel-print{position:absolute;left:0;top:0}
 .rel-page{margin:0}
 *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;
