// Shared control classes. One control height (36px, 44px on touch screens, see globals.css) for inputs,
// buttons and toggles; the button that starts or pays for a run is the only larger one (40px, and Cancel
// beside Pay). Radius 3px everywhere. Exactly one filled ink button per view.

export const INPUT =
  "h-9 min-w-0 rounded-[3px] border border-rule-strong bg-surface px-3 py-[7px] text-[14px] leading-5 text-foreground aria-invalid:border-bad disabled:opacity-60";

export const TEXTAREA =
  "min-w-0 rounded-[3px] border border-rule-strong bg-surface px-3 py-2 text-[14px] leading-5 text-foreground disabled:opacity-60";

export const BTN =
  "inline-flex h-9 shrink-0 items-center justify-center rounded-[3px] border border-rule-strong bg-transparent px-4 text-[14px] leading-5 text-foreground hover:border-foreground enabled:hover:bg-surface disabled:cursor-not-allowed disabled:border-rule disabled:text-muted disabled:hover:border-rule";

export const BTN_PRIMARY =
  "inline-flex h-10 shrink-0 items-center justify-center rounded-[3px] border border-foreground bg-foreground px-5 text-[14px] leading-5 font-semibold text-surface enabled:hover:bg-ink-hover disabled:cursor-not-allowed disabled:border-segment disabled:bg-segment disabled:text-muted";

/** A text button that reads as a link: ink, 1px underline that thickens on hover. The padding makes it 24px tall at least. */
export const TEXT_BTN =
  "py-0.5 text-foreground underline decoration-1 underline-offset-[3px] enabled:hover:decoration-2 disabled:cursor-not-allowed disabled:text-muted";

/** Mono inside 14px text (table cells, rows): plan ids and region codes, a size down so it matches the sans x-height. */
export const MONO_ID = "font-mono text-[13px]";

/** Mono for machine strings: ANS names, tx ids, signatures, JSON. */
export const MONO = "font-mono text-[12px] leading-4";
