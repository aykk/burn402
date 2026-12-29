"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { usdExact } from "@/lib/market/money";
import type { MarketRunView } from "@/lib/market/run";
import { ActionError } from "./ActionError";
import type { FocusNext } from "./MarketPanel";

/** A post that also returns the server's note on success, e.g. destroy answering "nothing is running". */
export type Send = (path: string, body?: unknown) => Promise<{ error: string | null; message: string | null }>;
import { Swatch } from "./BudgetMeter";
import { clock } from "./format";
import { sentence, shortAddress, solscanUrl, timeLeft } from "./market-copy";
import { BTN, MONO, MONO_ID, TEXT_BTN } from "./ui";
import { signTextWithWallet, useWallet } from "./wallet";
import { WalletConnect } from "./WalletConnect";

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3">
      <dt className="text-muted">{k}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** The SSH command with a Copy button; the button says Copied for two seconds. */
function SshLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <code className={`min-w-0 [overflow-wrap:anywhere] text-foreground ${MONO}`}>{command}</code>
      <button type="button" className={`shrink-0 text-[12px] leading-4 ${TEXT_BTN}`} onClick={() => void copy()}>
        {copied ? "Copied" : "Copy"}
      </button>
      <span role="status" className="sr-only">
        {copied ? "SSH command copied" : ""}
      </span>
      {failed && <span className="text-[12px] leading-4 text-muted">Select the command and copy it by hand.</span>}
    </div>
  );
}

/**
 * The rented machine: where it is, how to reach it, how long it has left, the payment, and Destroy now.
 * Shown from the moment a payment lands until the run is over.
 */
/** How long Destroy now stays off after it first appears, so a second click meant for Pay cannot land on it. */
const ARM_MS = 2000;

const ENDED = new Set<MarketRunView["phase"]>(["released", "failed", "refused"]);

export function MachinePanel({
  run,
  nowMs,
  send,
  headingRef,
  onFocusNext,
}: {
  run: MarketRunView;
  nowMs: number;
  send: Send;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onFocusNext?: (next: FocusNext) => void;
}) {
  const [destroying, setDestroying] = useState(false);
  const [destroyError, setDestroyError] = useState<string | null>(null);
  const [destroyNote, setDestroyNote] = useState<string | null>(null);
  // The run whose Destroy now has been on screen for ARM_MS; until then it is shown, but off.
  const [armedRun, setArmedRun] = useState<string | null>(null);
  // Blocks a second click in the same tick, before the busy state has rendered.
  const inFlight = useRef(false);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const wallet = useWallet();
  // An Ethereum wallet that paid the seller itself owns the machine: the seller answers only to its signature.
  const owner = run.selfManaged ? run.wallet : null;
  const m = run.machine;
  const p = run.payment;
  // The run this page watched before its machine existed. Only then can a click meant for Pay land on Destroy
  // now, so only then is it held off; on a page loaded with the machine already up it works at once.
  const [watchedRun, setWatchedRun] = useState<string | null>(null);
  if (!m && watchedRun !== run.id) setWatchedRun(run.id);

  // Gone only when the run says released; the seller-reported status alone does not end the machine block.
  const gone = run.phase === "released";
  const releasing = run.phase === "releasing";
  // A wallet-owned machine whose time ran out: the app could not see it go, so its owner can still destroy it to be sure.
  const ranOut = run.selfManaged && run.phase === "released" && m?.status === "expired";
  const canDestroy = m !== null && (!gone || ranOut) && run.phase !== "paying";
  const armed = armedRun === run.id || watchedRun !== run.id;

  useEffect(() => {
    if (!canDestroy || armed) return;
    const id = setTimeout(() => setArmedRun(run.id), ARM_MS);
    return () => clearTimeout(id);
  }, [canDestroy, armed, run.id]);

  if (!m && !p) return null;

  // A failed destroy leaves the run on ready (or failed) with the reason in its error.
  const runError = !gone && run.error && /destroy/i.test(run.error) ? run.error : null;
  const confirmed = p?.status === "confirmed";
  const ended = ENDED.has(run.phase);

  /**
   * One call to the seller as the wallet that owns the machine: the server hands over the seller's sign-in
   * message, the wallet signs it (free, it moves no money), and the server uses it once.
   */
  const asOwner = async (kind: "look" | "destroy" | "find"): Promise<{ error: string | null; message: string | null }> => {
    let ask: { message?: string; error?: string };
    try {
      const res = await fetch("/api/market/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run: run.id, signIn: kind }) });
      ask = (await res.json().catch(() => ({}))) as typeof ask;
      if (!res.ok || !ask.message) return { error: ask.error ?? `The server answered HTTP ${res.status}`, message: null };
    } catch {
      return { error: "Can't reach the site right now.", message: null };
    }
    const signed = await signTextWithWallet(ask.message, owner!);
    if (!signed.ok) return { error: signed.error, message: null };
    return send("/api/market/wallet", { run: run.id, signIn: kind, signature: signed.signature });
  };

  const check = async (kind: "look" | "find" = "look") => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setCheckError(null);
      setChecking(true);
      setCheckError((await asOwner(kind)).error);
    } finally {
      setChecking(false);
      inFlight.current = false;
    }
  };

  const destroy = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setDestroyError(null);
      setDestroyNote(null);
      setDestroying(true);
      onFocusNext?.("heading");
      const r = owner ? await asOwner("destroy") : await send("/api/market/destroy", { run: run.id });
      if (r.error) onFocusNext?.(null);
      setDestroyError(r.error);
      setDestroyNote(r.message);
    } finally {
      setDestroying(false);
      inFlight.current = false;
    }
  };
  const solscan = p ? solscanUrl(p.tx, run.market) : null;

  const secondsLeft = m?.destroyAt != null ? Math.max(0, (m.destroyAt - nowMs) / 1000) : null;

  return (
    <section aria-labelledby="machine-heading" className={`space-y-3 rounded-[3px] border px-4 py-4 sm:px-5 ${gone ? "border-rule" : "border-foreground bg-surface"}`}>
      <h3 id="machine-heading" ref={headingRef} tabIndex={-1} className="text-[14px] leading-5 font-semibold text-foreground focus:outline-none">
        {!m ? "Your payment" : gone ? "The machine you rented" : "Your machine"}
      </h3>

      <dl className="space-y-1.5">
        {m && (
          <Row k="Plan">
            <span className={MONO_ID}>{m.plan}</span> in <span className={MONO_ID}>{m.region}</span> <span className={`text-muted ${MONO}`}>{m.id}</span>
          </Row>
        )}
        {!gone && m && !m.ip && (
          <Row k="Status">
            <span className="text-foreground">{m.status}.</span>{" "}
            <span className="text-muted">
              {owner
                ? "The machine is your wallet's, so only your wallet can ask the seller whether it is up. On the real seller that usually takes 2 to 3 minutes: then press Check and sign."
                : "Waiting for an address. On the real seller this usually takes 2 to 3 minutes."}
            </span>
          </Row>
        )}
        {!m && p && !ended && (
          <Row k="Status">
            <span className="text-muted">
              {confirmed ? "Paid. Waiting for the seller to report the machine." : "Payment sent. Waiting for the seller to confirm it and report the machine."}
            </span>
          </Row>
        )}
        {!m && p && ended && (
          <Row k="Machine">
            <span className="text-foreground">{run.findable ? "Not known. The seller never said whether it made one." : "None was delivered."}</span>
          </Row>
        )}
        {!gone && m?.ip && (
          <Row k="IP address">
            <span className={`text-foreground ${MONO}`}>{m.ip}</span>
          </Row>
        )}
        {/* One row for logging in: on the test market there is no real machine, so no command is shown; on the
            real one, the command and whether the machine is ready for it yet. */}
        {!gone && m?.ip && (
          <Row k="Log in">
            {run.market === "test" ? (
              <span className="text-muted">A test machine is pretend, so there is nothing to log in to.</span>
            ) : (
              <span className="block space-y-1">
                {m.ssh && <SshLine command={m.ssh} />}
                <span className="block">
                  {m.port22 === "open" ? (
                    <span className="text-ok">Ready: you can log in now.</span>
                  ) : m.port22 === "closed" ? (
                    <span className="text-foreground">Not ready yet. The machine may still be starting; try in a minute.</span>
                  ) : (
                    <span className="text-muted">Checking whether it is ready…</span>
                  )}
                </span>
              </span>
            )}
          </Row>
        )}
        {!gone && run.phase === "ready" && secondsLeft !== null && (
          <Row k="Time left">
            <span className="font-medium text-foreground tabular-nums">{timeLeft(secondsLeft)}</span>
            <span className="text-muted">
              {owner ? `, your prepaid time ends at ${clock(m!.destroyAt!).slice(0, 5)} UTC` : `, destroyed at ${clock(m!.destroyAt!).slice(0, 5)} UTC`}
            </span>
          </Row>
        )}
        {owner && !gone && m && (
          <Row k="Owner">
            Your wallet <span className={MONO_ID}>{shortAddress(owner)}</span>
            <span className="text-muted">{run.checkedAt ? `, last checked at ${clock(run.checkedAt).slice(0, 5)} UTC` : ", not checked yet"}</span>
          </Row>
        )}
        {gone && (
          <Row k="Status">
            {m?.status === "expired"
              ? `The prepaid time ended${run.releasedAt ? ` at ${clock(run.releasedAt).slice(0, 5)} UTC` : ""}. A prepaid machine is the seller's to switch off then. This app cannot confirm that it did, because only your wallet can ask.`
              : m?.status === "gone"
                ? `The seller reports this machine destroyed${run.releasedAt ? ` (checked at ${clock(run.releasedAt).slice(0, 5)} UTC)` : ""}.`
                : owner
                  ? `Destroyed${run.releasedAt ? ` at ${clock(run.releasedAt).slice(0, 5)} UTC` : ""} with your wallet's signature.`
                  : `Destroyed${run.releasedAt ? ` at ${clock(run.releasedAt).slice(0, 5)} UTC` : ""} and gone from the seller's list.`}
          </Row>
        )}
        {p && (
          <Row k={confirmed ? "Paid" : "Sent"}>
            <span className="inline-flex flex-wrap items-center gap-x-2">
              <Swatch />
              <span className="font-semibold tabular-nums">{usdExact(p.atomic)} USDC</span>
              {!confirmed && <span className="text-foreground">not confirmed yet</span>}
              {solscan ? (
                <a href={solscan} target="_blank" rel="noreferrer" className="text-[12px] leading-4 whitespace-nowrap">
                  View the payment
                </a>
              ) : (
                <span className="text-[12px] leading-4 text-muted">{confirmed ? "The seller did not report a transaction id." : "No transaction id yet."}</span>
              )}
            </span>
          </Row>
        )}
      </dl>

      {/* The seller never answered a wallet-paid order: its list of machines opens only to that wallet's signature. */}
      {owner && run.findable && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            <button className={BTN} disabled={checking} onClick={() => void check("find")}>
              {checking ? "Check your wallet…" : "Look for my machine"}
            </button>
          </div>
          <p className="text-right text-[12px] leading-4 text-muted">This asks your wallet for a signature. It is free and moves no money.</p>
          {wallet.connected?.address.toLowerCase() !== owner.toLowerCase() && <WalletConnect only="evm" />}
          <ActionError what="No machine was found" message={checkError} onDismiss={() => setCheckError(null)} />
        </div>
      )}

      {canDestroy && (
        <div className="space-y-2">
          {/* At the far end of the block, never where Pay and rent was, and off for its first two seconds. */}
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            {runError && !destroyError && <span className="min-w-0 text-bad">{sentence(runError)}</span>}
            {/* A wallet-owned machine: each look at it is one signature in the wallet. */}
            {owner && (run.phase === "provisioning" || run.phase === "ready") && (
              <button className={BTN} disabled={checking || destroying} onClick={() => void check()}>
                {checking ? "Check your wallet…" : m?.ip ? "Check again" : "Check machine"}
              </button>
            )}
            <button className={BTN} disabled={!armed || destroying || releasing || checking} aria-describedby={armed ? undefined : "destroy-wait"} onClick={() => void destroy()}>
              {destroying || releasing ? (owner ? "Check your wallet…" : "Destroying…") : "Destroy now"}
            </button>
            {!armed && (
              <span id="destroy-wait" className="sr-only">
                Ready in two seconds, so a double click on Pay cannot destroy the machine by accident.
              </span>
            )}
          </div>
          {owner && <p className="text-right text-[12px] leading-4 text-muted">Checking and destroying each ask your wallet for a signature. It is free and moves no money.</p>}
          {owner && wallet.connected?.address.toLowerCase() !== owner.toLowerCase() && <WalletConnect only="evm" />}
          <ActionError what="The machine wasn't checked" message={checkError} onDismiss={() => setCheckError(null)} />
          <ActionError what="The machine wasn't destroyed" message={destroyError} onDismiss={() => setDestroyError(null)} />
        </div>
      )}
      {destroyNote && !destroyError && <p className="text-foreground">{sentence(destroyNote)}</p>}
    </section>
  );
}
