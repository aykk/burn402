import Link from "next/link";
import type { ReactNode } from "react";
import { Flame } from "@/app/components/Flame";

const PAGES = [
  { href: "/", label: "Rent" },
  { href: "/records", label: "Records" },
  { href: "/audit", label: "Overspend test" },
] as const;

export function Nav({
  current,
  burning = false,
  children,
}: {
  current: "/" | "/audit" | "/records";
  /** True while an agent is at work: the wordmark's flame burns faster. */
  burning?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      {/* First stop for the keyboard: past the page links, to the page itself. Seen only while it has focus. */}
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-[3px] focus:border focus:border-foreground focus:bg-surface focus:px-4 focus:py-2">
        Skip to the page
      </a>
      {/* Everything in the header sits on one baseline: the wordmark, the page links and the controls on the right.
          On a phone the controls stay beside the wordmark and the page links take a row of their own. */}
      <header className="flex shrink-0 flex-wrap items-baseline gap-x-8 gap-y-1 pb-4">
        {/* A zero-width strut the size of a control (36px, body text centred in it). It sets the row's height and
            baseline, so the header is identical on pages with a button on the right and pages with nothing there. */}
        <span aria-hidden className="-mr-8 inline-flex h-9 w-0 items-center">
          &nbsp;
        </span>
          <Link
            href="/"
            className="text-[19px] leading-none font-semibold tracking-[-0.01em] whitespace-nowrap text-foreground no-underline"
          >
            {/* The fire is drawn so it can flicker; it sits on the wordmark's baseline. It is decorative. */}
            <Flame size={20} lit={burning} className="mr-[3px] -translate-y-px align-[-3px]" />
            burn
            <span className="font-extrabold" style={{ fontStretch: "68%" }}>
              402
            </span>
          </Link>
          <nav aria-label="Pages" className="order-last flex basis-full items-baseline gap-6 border-b border-rule sm:order-none sm:basis-auto sm:border-0">
            {PAGES.map((page) => {
              const here = page.href === current;
              return (
                <Link
                  key={page.href}
                  href={page.href}
                  aria-current={here ? "page" : undefined}
                  className={`-mb-px border-b-2 py-[11px] whitespace-nowrap no-underline transition-colors sm:mb-0 sm:pt-1 sm:pb-0.5 ${
                    here
                      ? "border-foreground font-medium text-foreground"
                      : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  {page.label}
                </Link>
              );
            })}
          </nav>
        {children && (
          <span className="ml-auto flex flex-wrap items-baseline gap-x-6 gap-y-2">
            {children}
          </span>
        )}
      </header>
      <span id="content" tabIndex={-1} className="focus:outline-none" />
    </>
  );
}
