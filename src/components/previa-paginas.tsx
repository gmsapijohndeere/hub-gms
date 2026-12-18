import { useEffect, useRef, useState } from "react";

/** Pré-visualização de páginas A4 paisagem (285–297 mm ≈ 1077–1123 px): reduz para caber na largura da tela, sem barra de rolagem lateral. */
export function PreviaPaginas({ css, html, larguraPagina = 1077 }: { css: string; html: string; larguraPagina?: number }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ajusta = () => setEscala(Math.min(1, Math.max(0.2, (el.clientWidth - 24) / larguraPagina)));
    ajusta();
    const ro = new ResizeObserver(ajusta);
    ro.observe(el);
    return () => ro.disconnect();
  }, [larguraPagina]);
  return (
    <div ref={caixa} className="overflow-auto rounded-lg border p-3" style={{ background: "#E7E5DA" }}>
      <style>{css.replace(/@page[^}]*}/, "")}</style>
      <div className="adb" style={{ zoom: escala }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
