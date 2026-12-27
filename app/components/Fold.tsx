"use client";

/** A text toggle that reads "Show …" or "Hide …" before its label. */
export function Fold({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="py-0.5 text-[14px] leading-5 text-muted underline decoration-1 underline-offset-[3px] hover:text-foreground"
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? "Hide" : "Show"} {label}
    </button>
  );
}
