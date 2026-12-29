import type { MarketRunView } from "@/lib/market/run";

/** The one thing the owner must still be able to do when the part of the page that normally offers it has crashed. */
export type Rescue =
  | { kind: "stop" | "cancel" | "destroy"; label: string; busy: string; failed: string; body: { run: string; cancel?: true } }
  | { kind: "wallet"; note: string };

/**
 * The way out of a run, from its phase alone, so it cannot fail for the reason the panel did. Never Pay: paying
 * needs the amount on screen, and that is what could not be shown. Destroy follows the machine panel's own rule.
 */
export function rescueFor(run: Pick<MarketRunView, "id" | "phase" | "machine" | "selfManaged"> | null): Rescue | null {
  if (!run) return null;
  switch (run.phase) {
    case "scanning":
    case "choosing":
    case "quoting":
      return { kind: "stop", label: "Stop", busy: "Stopping…", failed: "The run didn't stop", body: { run: run.id } };
    case "approval":
      return { kind: "cancel", label: "Cancel", busy: "Cancelling…", failed: "The run wasn't cancelled", body: { run: run.id, cancel: true } };
    case "paying":
    case "releasing":
    case "released":
      return null;
    default:
      if (!run.machine) return null;
      if (run.selfManaged) {
        return {
          kind: "wallet",
          note: "This machine belongs to your wallet, so destroying it early needs your wallet's signature. Reload the page to get that button back. Its time is prepaid, so nothing more is charged.",
        };
      }
      return { kind: "destroy", label: "Destroy now", busy: "Destroying…", failed: "The machine wasn't destroyed", body: { run: run.id } };
  }
}
