"use client";

import { useRef, useState } from "react";
import type { MarketRunView } from "@/lib/market/run";
import { ActionError, type Post } from "./ActionError";
import { approvalDetail, approvalSentence, billedHoursLine, shortAddress, surchargeLine } from "./market-copy";
import type { FocusNext } from "./MarketPanel";
import { BTN } from "./ui";
import { readyWalletForNetwork, signPaymentWithWallet, signWithWallet, useWallet, type EvmNetwork, type WalletChain } from "./wallet";
import { WalletConnect } from "./WalletConnect";

const PAY_TEST =
  "inline-flex h-10 shrink-0 items-center rounded-[3px] border border-foreground bg-foreground px-5 text-[14px] leading-5 font-semibold text-surface enabled:hover:bg-ink-hover disabled:cursor-not-allowed disabled:border-segment disabled:bg-segment disabled:text-muted";

/** The one control that spends real money: amber, the site's money colour, with ink text (7.3:1). */
const PAY_REAL =
  "inline-flex h-10 shrink-0 items-center rounded-[3px] border border-amber bg-amber px-5 text-[14px] leading-5 font-semibold text-foreground enabled:hover:border-foreground disabled:cursor-not-allowed disabled:border-segment disabled:bg-segment disabled:text-muted";

/**
 * The approval stop: exactly what will be paid, to whom and for what, then Pay and rent or Cancel.
 * Pay sends the one-time code the run issued with the quote; without a wallet for this market it is off,
 * with the reason beside it.
 */
export function ApprovalBar({ run, walletReady, post, onFocusNext }: { run: MarketRunView; walletReady: boolean; post: Post; onFocusNext?: (next: FocusNext) => void }) {
  const [busy, setBusy] = useState<"wallet" | "pay" | "cancel" | null>(null);
  const wallet = useWallet();
  const [payError, setPayError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  // Blocks a second Pay or Cancel in the same tick, before the busy state has rendered.
  const inFlight = useRef(false);
  const a = run.approval;
  if (!a) return null;
  const real = run.market === "real";

  /**
   * A run paid from the visitor's own wallet: the server prepares an approval for exactly this amount, the
   * wallet shows it and signs, and the signed approval goes back with the one-time code. Declining in the
   * wallet leaves the run waiting here; nothing was sent.
   */
  const payFromWallet = async (address: string): Promise<string | null> => {
    setBusy("wallet");
    let prepared: { transaction?: string; chain?: WalletChain; error?: string };
    try {
      const res = await fetch("/api/market/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run: run.id, code: a.code }) });
      prepared = (await res.json().catch(() => ({}))) as typeof prepared;
      if (!res.ok || !prepared.transaction || !prepared.chain) return prepared.error ?? `The server answered HTTP ${res.status}`;
    } catch {
      return "Can't reach the site right now. Nothing was sent.";
    }
    const signed = await signWithWallet(prepared.transaction, prepared.chain, address);
    if (!signed.ok) return signed.error;
    setBusy("pay");
    return post("/api/market/approve", { run: run.id, code: a.code, signedTransaction: signed.signed });
  };

  /**
   * A run an Ethereum wallet pays for itself, on Base: the server prepares one message (USDC, exactly this
   * amount, to the seller), the wallet shows it and signs, and the signature goes back with the one-time
   * code. Signing costs nothing; declining leaves the run waiting here, and nothing was sent.
   */
  const payFromEthereumWallet = async (address: string): Promise<string | null> => {
    setBusy("wallet");
    type Prepared = { typedData?: unknown; network?: EvmNetwork; error?: string };
    const prepare = async (): Promise<Prepared> => {
      try {
        const res = await fetch("/api/market/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run: run.id, code: a.code }) });
        const body = (await res.json().catch(() => ({}))) as Prepared;
        return res.ok && body.typedData && body.network ? body : { error: body.error ?? `The server answered HTTP ${res.status}` };
      } catch {
        return { error: "Can't reach the site right now. Nothing was sent." };
      }
    };
    let prepared = await prepare();
    if (!prepared.typedData || !prepared.network) return prepared.error ?? "The payment could not be prepared.";
    // The message is good for a few minutes only. If the wallet first had to be moved to the payment's network
    // (which can take a while the first time), a fresh one is prepared before the wallet is asked to sign.
    const ready = await readyWalletForNetwork(prepared.network, address);
    if (!ready.ok) return ready.error;
    if (ready.moved) {
      prepared = await prepare();
      if (!prepared.typedData || !prepared.network) return prepared.error ?? "The payment could not be prepared.";
    }
    const signed = await signPaymentWithWallet(prepared.typedData, prepared.network, address);
    if (!signed.ok) return signed.error;
    setBusy("pay");
    return post("/api/market/approve", { run: run.id, code: a.code, signature: signed.signature });
  };

  // The guard is released in `finally`, so a throw can never leave Pay and Cancel dead.
  const pay = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setPayError(null);
      setBusy("pay");
      // This bar goes away once the payment is sent: focus moves on to the machine block.
      onFocusNext?.("machine");
      const failed = !run.wallet ? await post("/api/market/approve", { run: run.id, code: a.code }) : run.selfManaged ? await payFromEthereumWallet(run.wallet) : await payFromWallet(run.wallet);
      if (failed) onFocusNext?.(null);
      setPayError(failed);
    } finally {
      setBusy(null);
      inFlight.current = false;
    }
  };
  const cancel = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setCancelError(null);
      setBusy("cancel");
      onFocusNext?.("heading");
      const failed = await post("/api/market/destroy", { run: run.id, cancel: true });
      if (failed) onFocusNext?.(null);
      setCancelError(failed);
    } finally {
      setBusy(null);
      inFlight.current = false;
    }
  };
  const surcharge = surchargeLine(a.surcharge);
  // "2 hours" in the sentence above, when 1 was asked for, is explained rather than left to surprise.
  const billed = billedHoursLine(run.need.hours, a.hours);

  // Paid from the visitor's own wallet: it must be connected, on the account the run was started with.
  const own = run.wallet;
  // an Ethereum address is the same in any letter case
  const ownReady = own === null || (run.selfManaged ? wallet.connected?.address.toLowerCase() === own.toLowerCase() : wallet.connected?.address === own);
  // a wallet that pays the seller itself needs no wallet of the app's
  const agentReady = walletReady || run.selfManaged;
  const reason = !agentReady
    ? real
      ? "Fund a mainnet wallet to pay on the real market."
      : "Set up the devnet wallet to pay on the test market."
    : !ownReady
      ? wallet.connected
        ? `Switch your wallet to ${shortAddress(own!)}, the account this rental was started with.`
        : `Connect the wallet ${shortAddress(own!)} to approve the payment.`
      : null;

  return (
    <section aria-labelledby="approval-heading" className="space-y-4 rounded-[3px] border border-foreground bg-surface px-4 py-4 sm:px-5">
      <div>
        <h3 id="approval-heading" className="text-[14px] leading-5 font-semibold text-foreground">
          Your approval
        </h3>
        <p className="mt-1 max-w-[60ch] text-[16px] leading-[22px] font-semibold text-foreground tabular-nums [overflow-wrap:anywhere]">{approvalSentence(a)}</p>
        <p className="mt-1 max-w-[64ch] text-foreground tabular-nums">{approvalDetail(a)}</p>
        {billed && <p className="mt-1 max-w-[64ch] text-foreground">{billed}</p>}
        {surcharge && <p className="mt-1 max-w-[64ch] text-foreground">{surcharge}</p>}
        {own && !run.selfManaged && (
          <p className="mt-1 max-w-[64ch] text-foreground">
            Your wallet {shortAddress(own)} will ask you to approve exactly {a.exact}. Your agent then pays the seller from it. Your wallet also pays a network fee of well
            under a cent.
          </p>
        )}
        {own && run.selfManaged && (
          <p className="mt-1 max-w-[64ch] text-foreground">
            Your wallet {shortAddress(own)} will ask you to sign a payment of exactly {a.exact} to the seller. Signing is free: there is no network fee. The machine
            will belong to your wallet, so you sign again each time you check on it or destroy it.
          </p>
        )}
        <p className="mt-1 max-w-[64ch] text-muted">
          This price is fixed. Your agent refuses to pay if the seller asks for more, or for more than your limits.
        </p>
      </div>
      <div className="space-y-2">
        {real && <p className="font-medium text-foreground">This spends real money and cannot be undone.</p>}
        {/* Paid from the visitor's own wallet: the money never passes through this site, so it cannot give any back. */}
        {real && own && (
          <p className="max-w-[64ch] text-foreground">
            The money goes straight from your wallet to the seller. If no machine comes up, this site cannot refund it, but it shows you the payment so you can ask the
            seller.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button className={real ? PAY_REAL : PAY_TEST} disabled={busy !== null || !agentReady || !ownReady} aria-describedby={reason ? "pay-reason" : undefined} onClick={() => void pay()}>
            {busy === "wallet" ? "Check your wallet…" : busy === "pay" ? "Paying…" : own ? (run.selfManaged ? "Sign in wallet and rent" : "Approve in wallet and rent") : "Pay and rent"}
          </button>
          <button className={`${BTN} h-10`} disabled={busy !== null} onClick={() => void cancel()}>
            {busy === "cancel" ? "Cancelling…" : "Cancel"}
          </button>
          {reason && (
            <span id="pay-reason" className="min-w-0 text-foreground">
              {reason}
            </span>
          )}
        </div>
        {own && !ownReady && <WalletConnect only={run.selfManaged ? "evm" : "solana"} />}
        <ActionError what="The payment didn't go ahead" message={payError} onDismiss={() => setPayError(null)} />
        <ActionError what="The run wasn't cancelled" message={cancelError} onDismiss={() => setCancelError(null)} />
      </div>
    </section>
  );
}
