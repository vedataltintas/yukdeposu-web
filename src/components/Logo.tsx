import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline", className)}>
      <span className="font-bold tracking-tight text-brand-deep">ulax</span>
    </span>
  );
}
