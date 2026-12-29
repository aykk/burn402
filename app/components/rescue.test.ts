import { describe, expect, it } from "vitest";
import type { MarketRunView } from "@/lib/market/run";
import { rescueFor } from "./rescue";

const machine = { id: "m1" } as unknown as MarketRunView["machine"];
const at = (phase: MarketRunView["phase"], over: Partial<MarketRunView> = {}) => rescueFor({ id: "r1", phase, machine: null, selfManaged: false, ...over });

describe("rescueFor", () => {
  it("offers nothing without a run", () => expect(rescueFor(null)).toBeNull());

  it("stops a run that has not reached a price", () => {
    for (const p of ["scanning", "choosing", "quoting"] as const) expect(at(p)).toMatchObject({ kind: "stop", body: { run: "r1" } });
  });

  it("cancels at the approval stop, and never pays", () => {
    const r = at("approval");
    expect(r).toMatchObject({ kind: "cancel", body: { run: "r1", cancel: true } });
    expect(JSON.stringify(r)).not.toMatch(/pay/i);
  });

  it("offers nothing while a payment or a release is on its way, or once the machine is gone", () => {
    for (const p of ["paying", "releasing", "released"] as const) expect(at(p, { machine })).toBeNull();
  });

  it("destroys a machine that is still up, also after a failure", () => {
    for (const p of ["provisioning", "ready", "failed"] as const) expect(at(p, { machine })).toMatchObject({ kind: "destroy", body: { run: "r1" } });
  });

  it("offers nothing when there is no machine to destroy", () => {
    for (const p of ["provisioning", "failed", "refused"] as const) expect(at(p)).toBeNull();
  });

  it("explains a machine that only the visitor's wallet can destroy", () => {
    expect(at("ready", { machine, selfManaged: true })).toMatchObject({ kind: "wallet" });
  });
});
