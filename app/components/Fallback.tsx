"use client";

import { catchError, type ErrorInfo } from "next/error";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MarketRunView } from "@/lib/market/run";
import { ActionError } from "./ActionError";
import type { Send } from "./MachinePanel";
import { rescueFor, type Rescue } from "./rescue";
import { BTN, TEXT_BTN } from "./ui";

type FallbackProps = {
  /** What is missing, as the start of a sentence: "The price table". */
  what: string;
  /** Anything that means the data moved on (a run's id and phase). A change tries the part again by itself. Never the polled object. */
  resetKey?: string;
  /** What this means for the reader, when it is not obvious. */
  note?: string;
  /** The buttons the missing part would have offered. */
  controls?: ReactNode;
};

function Missing({ what, resetKey, note, controls, reset }: FallbackProps & { reset: () => void }) {
  const seen = useRef(resetKey);
  useEffect(() => {
    if (seen.current === resetKey) return;
    seen.current = resetKey;
    reset();
  }, [resetKey, reset]);
  return (
    <div className="space-y-3">
      <div role="status" className="flex max-w-[64ch] flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="min-w-0 text-muted">
          {what} couldn&apos;t be shown. {note}
        </p>
        <button type="button" className={`shrink-0 text-[14px] leading-5 ${TEXT_BTN}`} onClick={reset}>
          Try again
        </button>
      </div>
      {controls}
    </div>
  );
}

/**
 * Wraps one part of the page. If that part throws while rendering, a line takes its place and everything
 * around it (Pay, Stop, Destroy now) stays up.
 */
export const Guard = catchError((props: FallbackProps, { reset }: ErrorInfo) => <Missing {...props} reset={reset} />);

/** How long Destroy now stays off after it appears here, so a click meant for Pay cannot land on it (as in the machine panel). */
const ARM_MS = 2000;

function RescueButton({ rescue, send }: { rescue: Exclude<Rescue, { kind: "wallet" }>; send: Send }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(rescue.kind !== "destroy");
  const inFlight = useRef(false);
  useEffect(() => {
    if (armed) return;
    const id = setTimeout(() => setArmed(true), ARM_MS);
    return () => clearTimeout(id);
  }, [armed]);
  const act = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy(true);
    try {
      setError((await send("/api/market/destroy", rescue.body)).error);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };
  return (
    <div className="space-y-2">
      <button type="button" className={BTN} disabled={busy || !armed} onClick={() => void act()}>
        {busy ? rescue.busy : rescue.label}
      </button>
      <ActionError what={rescue.failed} message={error} onDismiss={() => setError(null)} />
    </div>
  );
}

/** Stop, Cancel or Destroy now, whichever the run needs, built from nothing but its phase. */
export function RunControls({ run, send }: { run: MarketRunView | null; send: Send }) {
  const rescue = rescueFor(run);
  if (!run || !rescue) return null;
  if (rescue.kind === "wallet") return <p className="max-w-[64ch] text-foreground">{rescue.note}</p>;
  return <RescueButton key={`${run.id}:${rescue.kind}`} rescue={rescue} send={send} />;
}
