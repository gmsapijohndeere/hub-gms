import type { ReactNode } from "react";
import { BrandMark } from "./brand";

/** Moldura das telas de fora do Hub (entrar, criar senha, banco fora do ar): faixa verde com a logo e o cartão ao lado ou embaixo. */
export function TelaEntrada({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen grid-rows-[auto_1fr] bg-background lg:grid-cols-2 lg:grid-rows-1">
      <div className="relative grid place-items-center overflow-hidden bg-secondary px-6 pb-24 pt-14 lg:p-12">
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          {[150, 230, 310, 390, 470].map((r) => <circle key={r} cx="650" cy="140" r={r} fill="none" stroke="#A0C64B" strokeOpacity="0.16" strokeWidth="1.5" />)}
          {[120, 190, 260].map((r) => <circle key={r} cx="90" cy="740" r={r} fill="none" stroke="#E1B75A" strokeOpacity="0.18" strokeWidth="1.5" />)}
        </svg>
        <div className="relative flex flex-col items-center gap-6 text-center text-secondary-foreground">
          <BrandMark branca altura="h-28 lg:h-44" />
          <p className="max-w-xs text-sm opacity-90 lg:text-base">Hub de operações das fazendas</p>
        </div>
      </div>
      <div className="relative -mt-14 flex items-start justify-center px-4 pb-10 lg:mt-0 lg:items-center">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-brand sm:p-8">{children}</div>
      </div>
    </div>
  );
}
