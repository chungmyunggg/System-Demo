import { cn } from "@/lib/utils";

// Soft app-icon tile: a rounded square with a light tint of the tone behind a symbol in the full tone.
// Kept low-opacity on purpose so it never competes with the solid brand tile in the sidebar.
const TONES = {
  accent: "bg-accent/[0.14] text-accent",
  success: "bg-success/[0.14] text-success",
  warning: "bg-warning/[0.14] text-warning",
  danger: "bg-danger/[0.14] text-danger",
  frozen: "bg-frozen/[0.14] text-frozen",
  purple: "bg-[rgb(175_82_222/0.14)] text-[rgb(175,82,222)]",
  indigo: "bg-[rgb(88_86_214/0.14)] text-[rgb(88,86,214)]",
  neutral: "bg-[rgb(142_142_147/0.16)] text-[rgb(142,142,147)]"
};

const SIZES = {
  sm: { box: "size-7 rounded-[8px]", icon: 16 },
  md: { box: "size-10 rounded-[11px]", icon: 22 },
  lg: { box: "size-14 rounded-[15px]", icon: 28 }
};

export default function IconTile({ icon: Icon, tone = "accent", size = "md", className }) {
  const s = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center", TONES[tone], s.box, className)}
    >
      <Icon size={s.icon} strokeWidth={2} />
    </span>
  );
}
