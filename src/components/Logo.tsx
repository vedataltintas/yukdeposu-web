import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 shrink-0", className)}>
      <img
        src="/assets/aistudio/yukdeposu-png_8b5c41fe.png"
        alt="Yük Deposu — Türkiye Dijital Yük Borsası ve Ters İhale Lojistik Platformu Logosu"
        width={40}
        height={40}
        decoding="async"
        className="h-10 w-auto rounded-md object-contain shadow-xs"
      />
      <span className="font-bold tracking-tight text-brand-deep whitespace-nowrap">
        YÜK DEPOSU
      </span>
    </span>
  );
}
