/** Logo oficial da GMS: colorida em fundo claro, branca em fundo escuro. Só muda o tamanho. */
export function BrandMark({ className = "", branca = false, altura = "h-11" }: { className?: string; branca?: boolean; altura?: string }) {
  return (
    <div className={`flex items-center ${className}`}>
      <img src={branca ? "/gms-logo-branca-420.png" : "/gms-logo-420.png"} alt="GMS Agronegócios" width={420} height={230} className={`${altura} w-auto shrink-0 object-contain`} />
    </div>
  );
}

/** Só o símbolo (semente e folha), para o menu recolhido e o carregamento. */
export function Simbolo({ className = "h-8" }: { className?: string }) {
  return <img src="/gms-simbolo.png" alt="GMS" width={130} height={160} className={`${className} w-auto object-contain`} />;
}
