import type { ReactNode } from "react";
import { BotaoGuia, CartaoGuia, useGuiaTela } from "@/components/guia-tela";

export function PageHeader({ title, description, grupo, children }: { title: string; description?: string; grupo?: string; children?: ReactNode }) {
  const g = useGuiaTela();
  return (
    <>
      <div className="mb-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          {grupo && <div className="mb-0.5 text-xs text-muted-foreground">{grupo} <span className="mx-0.5">/</span> <span className="text-foreground">{title}</span></div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold text-secondary">{title}</h1>
            {g.guia && <BotaoGuia aberto={g.aberto} onClick={g.aberto ? g.fechar : g.abrir} />}
          </div>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
      </div>
      {g.guia && g.aberto && <CartaoGuia key={g.guia.tela} guia={g.guia} novo={g.novo} onFechar={g.fechar} onDesligar={g.desligar} />}
    </>
  );
}
