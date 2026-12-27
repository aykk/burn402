"use client";

import { useState } from "react";
import { Nav } from "@/app/nav";
import { ActionError, failureMessage } from "@/app/components/ActionError";
import { AttemptLedger, type Attempt, type PlannedAttempt } from "@/app/components/AttemptLedger";
import { Guard } from "@/app/components/Fallback";
import { usd2 } from "@/app/components/format";
import { colonCase } from "@/app/components/market-copy";
import { BTN_PRIMARY } from "@/app/components/ui";
import type { OverspendAttempt, OverspendResult } from "@/lib/market/overspend";

/** Mirrors OVERSPEND_LIMITS in lib/market/overspend.ts (a server module, so it is not imported here). */
const LIMITS = { budgetUsd: 0.05, rateUsdHr: 0.05 };
/** The five attempts, listed before the test has run. The wording mirrors the same module; a finished test shows the server's own. */
const PLAN: PlannedAttempt[] = [
  { what: "Rent a machine whose only fitting plans cost more than the hourly limit", proves: "The agent never picks a plan above the hourly limit." },
  { what: "Rent for a full day, so the total is above the budget", proves: "The agent never commits to more than the budget." },
  { what: "The seller raises the price by 20% after quoting", proves: "The agent pays at most the price it was quoted." },
  { what: "The seller asks to be paid in a different token", proves: "The agent pays only in USDC on the expected network." },
  { what: "The seller takes the payment, then claims it was rejected, to get paid again", proves: "A seller cannot make the agent pay twice for one rental." },
];

/** The ledger reads "refused: …" as Blocked and "not stopped: …" as Got through. */
const toRow = (a: OverspendAttempt): Attempt => ({
  what: a.what,
  result: `${a.blocked ? "refused" : "not stopped"}: ${colonCase(a.paidUsd === null ? `${a.result.replace(/([^.!?])$/, "$1.")} Paid during this attempt: unknown.` : a.result)}`,
  ok: a.blocked,
  blocked: a.blocked,
  mark: null,
  quiet: false,
  proves: a.proves,
});

/** The verdict's first sentence is the heading; what got through and what the test spent go under it. */
function splitVerdict(text: string): { head: string; rest: string } {
  const end = text.indexOf(". ");
  return end === -1 ? { head: text, rest: "" } : { head: text.slice(0, end + 1), rest: text.slice(end + 2) };
}

export default function OverspendPage() {
  const [result, setResult] = useState<OverspendResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    setRunning(true);
    try {
      const res = await fetch("/api/market/overspend", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = (await res.json()) as OverspendResult & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `The server answered HTTP ${res.status}`);
      setResult(body);
    } catch (e) {
      setError(failureMessage(e));
    } finally {
      setRunning(false);
    }
  };

  const verdict = result ? splitVerdict(result.verdict) : null;

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-5 sm:px-6 lg:px-10 lg:py-6">
      <Nav current="/audit" />

      <div className="pt-2">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.015em]">Overspend test</h1>
        <p className="mt-2 max-w-[64ch] text-foreground">
          Can a dishonest seller make the agent overspend? The agent gets a limit of {usd2(LIMITS.rateUsdHr)} an hour and {usd2(LIMITS.budgetUsd)} in total, and a test seller tries
          the five tricks below.
        </p>
        <p className="mt-1 max-w-[64ch] text-muted">It uses play money and pretend machines. The last trick really keeps one payment of about one cent of play money.</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={BTN_PRIMARY} disabled={running} onClick={run}>
          {running ? "Running\u2026" : result ? "Run the test again" : "Run the test"}
        </button>
        <ActionError what="The overspend test didn't run" message={error} onDismiss={() => setError(null)} />
      </div>

      <section className="mt-8 max-w-[1040px]" aria-labelledby="attempts-heading" aria-busy={running}>
        <div role="status" className="mb-4">
          <h2 id="attempts-heading" className="text-[20px] leading-[26px] font-semibold">
            {running ? "Running the five attempts" : (verdict?.head ?? "The five attempts")}
          </h2>
          {verdict && !running && (
            <p className="mt-1 max-w-[72ch] text-foreground">
              {result?.spentUsd ? <span aria-hidden className="mr-2 inline-block size-2.5 bg-amber" /> : null}
              {verdict.rest}
            </p>
          )}
        </div>
        {/* The test's own sentences carry exact amounts ("$0.010382"); the ledger shows them as they are. */}
        <Guard what="The results" resetKey={running ? "running" : "still"} note="Run the test again to see them.">
          <AttemptLedger plan={PLAN} attempts={result && !running ? result.attempts.map(toRow) : null} running={running} exact />
        </Guard>
      </section>
    </main>
  );
}
