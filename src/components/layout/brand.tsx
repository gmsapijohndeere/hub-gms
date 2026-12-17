export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="grid size-9 shrink-0 place-items-center rounded-md bg-primary font-bold text-foreground">G</div>
      <div className="min-w-0 leading-tight">
        <div className="font-bold tracking-wide">HUB GMS</div>
        <div className="truncate text-xs opacity-70">GMS Agronegócios</div>
      </div>
    </div>
  );
}
