"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BTN, BTN_PRIMARY } from "@/app/components/ui";

/** The last resort for a page that could not be shown at all. The rental is run by the server, so it does not depend on this page. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-5 sm:px-6 lg:px-10 lg:py-6">
      <Link href="/" className="w-fit text-[19px] leading-9 font-semibold tracking-[-0.01em] text-foreground no-underline">
        burn402
      </Link>
      <div role="alert" className="mt-8 max-w-[64ch] space-y-3">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.015em]">This page couldn&apos;t be shown</h1>
        <p className="text-foreground">
          Nothing is paid by this. A rental that is already running carries on without the page, and its machine is still destroyed when the time is up.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button type="button" className={BTN_PRIMARY} onClick={retry}>
            Try again
          </button>
          <button type="button" className={`${BTN} h-10`} onClick={() => window.location.reload()}>
            Reload the page
          </button>
        </div>
      </div>
    </main>
  );
}
