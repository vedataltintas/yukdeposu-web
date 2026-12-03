import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 shrink-0", className)}>
      <img
        src="/assets/aistudio/yukdeposu-png_8b5c41fe.png"
        alt="YÜK DEPOSU"
        className="h-9 w-auto rounded bg-white/95 px-1 py-0.5 object-contain"
      />
      <span className="font-bold tracking-tight text-brand-deep whitespace-nowrap">
        YÜK DEPOSU
      </span>
    </span>
  );
}
