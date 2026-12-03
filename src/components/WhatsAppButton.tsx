import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";

/**
 * Normalize a phone number to international format for wa.me links.
 * Assumes Turkish numbers if no country code is provided.
 */
function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("90")) return digits;
  if (digits.startsWith("0")) return "90" + digits.slice(1);
  if (digits.length === 10) return "90" + digits;
  return digits;
}

interface Props {
  phone?: string | null;
  message?: string;
  label?: string;
  size?: "sm" | "default" | "icon";
  variant?: "default" | "outline" | "ghost";
  className?: string;
}

export function WhatsAppButton({
  phone,
  message,
  label = "WhatsApp",
  size = "sm",
  variant = "outline",
  className,
}: Props) {
  const normalized = phone ? normalizePhone(phone) : "";
  const disabled = !normalized;
  const href = normalized
    ? `https://wa.me/${normalized}${message ? `?text=${encodeURIComponent(message)}` : ""}`
    : "#";

  if (disabled) {
    return (
      <Button size={size} variant={variant} disabled className={className}>
        <MessageCircle className="h-4 w-4" />
        {size !== "icon" && <span className="ml-1">{label}</span>}
      </Button>
    );
  }

  return (
    <Button asChild size={size} variant={variant} className={className}>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <MessageCircle className="h-4 w-4 text-[#25D366]" />
        {size !== "icon" && <span className="ml-1">{label}</span>}
      </a>
    </Button>
  );
}
