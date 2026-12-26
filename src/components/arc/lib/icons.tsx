import type { LucideIcon } from "lucide-react";

type IconProps = { icon: LucideIcon; size?: 14 | 16 | 18 | 20; className?: string };

/** Süs ikonu. Erişilebilir ad, ikonu saran düğmededir. */
export function Icon({ icon: Glyph, size = 16, className }: IconProps) {
  return <Glyph size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
}
