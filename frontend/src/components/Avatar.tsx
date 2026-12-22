import { getInitials } from "@/lib/format";
import { HashIcon } from "./Icons";

const TONES = [
  "bg-zinc-800 text-zinc-100 border-white/10",
  "bg-slate-800 text-slate-100 border-white/10",
  "bg-neutral-800 text-neutral-100 border-white/10",
  "bg-emerald-950/80 text-emerald-200 border-emerald-500/20",
  "bg-sky-950/80 text-sky-200 border-sky-500/20",
  "bg-amber-950/70 text-amber-200 border-amber-500/20",
];

function toneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return TONES[Math.abs(hash) % TONES.length];
}

interface AvatarProps {
  name: string;
  size?: "sm" | "md" | "lg";
  isGroup?: boolean;
  status?: "online" | "offline";
}

export function Avatar({
  name,
  size = "md",
  isGroup = false,
  status,
}: AvatarProps) {
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-[11px]"
      : size === "lg"
        ? "h-10 w-10 text-sm"
        : "h-9 w-9 text-xs";

  const dotClass = size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5";

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`flex items-center justify-center rounded-xl border font-semibold tracking-tight ${sizeClass} ${
          isGroup
            ? "border-white/10 bg-[#1F1F24] text-zinc-200"
            : toneForName(name)
        }`}
      >
        {isGroup ? <HashIcon className="h-4 w-4" /> : getInitials(name)}
      </div>
      {status && (
        <span
          aria-label={status === "online" ? "Online" : "Offline"}
          className={`absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-[#111114] ${dotClass} ${
            status === "online" ? "bg-emerald-500" : "bg-zinc-600"
          }`}
        />
      )}
    </div>
  );
}
