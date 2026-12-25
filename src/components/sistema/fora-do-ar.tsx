import { useEffect, useRef, useState } from "react";
import { DatabaseZap, RefreshCw } from "lucide-react";
import { BrandMark } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";

const ESPERA_S = 60;

/** Tela de quando a pessoa tem acesso, mas o banco não responde: a sessão é mantida e o Hub tenta de novo sozinho. */
export function ForaDoAr({ tentando, onTentar }: { tentando: boolean; onTentar: () => void }) {
  const [falta, setFalta] = useState(ESPERA_S);
  const tentar = useRef(onTentar);
  tentar.current = onTentar;

  useEffect(() => {
    if (tentando) return;
    setFalta(ESPERA_S);
    const fim = Date.now() + ESPERA_S * 1000; // pelo relógio: a aba em segundo plano atrasa os intervalos
    const t = setInterval(() => {
      const s = Math.ceil((fim - Date.now()) / 1000);
      if (s > 0) { setFalta(s); return; }
      clearInterval(t);
      setFalta(0);
      tentar.current();
    }, 1000);
    return () => clearInterval(t);
  }, [tentando]);

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-brand sm:p-8" role="status">
        <BrandMark className="mb-6" />
        <span className="mb-4 grid size-12 place-items-center rounded-full bg-accent/30 text-earth"><DatabaseZap className="size-6" /></span>
        <h1 className="mb-2 text-xl font-bold text-secondary">Hub temporariamente indisponível</h1>
        <p className="text-sm text-muted-foreground">
          O banco de dados não está respondendo agora. Você continua conectado: assim que ele voltar, o Hub abre sozinho, sem pedir a senha de novo.
        </p>
        <Button className="mt-6 h-11 w-full" onClick={onTentar} disabled={tentando}>
          <RefreshCw className={`size-4 ${tentando ? "animate-spin" : ""}`} />{tentando ? "Tentando…" : "Tentar de novo"}
        </Button>
        <p className="mt-3 text-center text-xs text-muted-foreground">{tentando ? "Falando com o banco de dados…" : `Nova tentativa automática em ${falta} s`}</p>
      </div>
    </div>
  );
}
