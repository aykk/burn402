import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-5 sm:px-6 lg:px-10 lg:py-6">
      <Link href="/" className="w-fit text-[19px] leading-9 font-semibold tracking-[-0.01em] text-foreground no-underline">
        burn402
      </Link>
      <div className="mt-8 max-w-[64ch] space-y-3">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.015em]">There is no page here</h1>
        <p className="text-foreground">The address may be mistyped, or the page has moved.</p>
        <ul className="space-y-1">
          <li>
            <Link href="/">Rent a machine</Link>
          </li>
          <li>
            <Link href="/records">See the records</Link>
          </li>
          <li>
            <Link href="/audit">Run the overspend test</Link>
          </li>
        </ul>
      </div>
    </main>
  );
}
