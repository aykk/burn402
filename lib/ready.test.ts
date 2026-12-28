import { describe, expect, it } from "vitest";
import { addressFinding, report, sectionVerdict, walletFinding, type Finding } from "./ready";

const f = (status: Finding["status"]): Finding => ({ name: "x", status, note: "y" });

describe("walletFinding", () => {
  it("says what a wallet holds, never more than it does", () => {
    expect(walletFinding("Wallet", "abc", BigInt(1_239_999), "USDC")).toEqual({ name: "Wallet", status: "ok", note: "abc holds $1.23 USDC" });
  });
  it("calls a wallet that cannot pay for anything missing", () => {
    expect(walletFinding("Wallet", "abc", BigInt(9_999), "test USDC").status).toBe("missing");
    expect(walletFinding("Wallet", "abc", BigInt(10_000), "test USDC").status).toBe("ok");
  });
  it("does not read a network failure as an empty wallet", () => {
    const finding = walletFinding("Wallet", "abc", null, "USDC");
    expect(finding.status).toBe("unknown");
    expect(finding.note).not.toContain("$0");
  });
});

describe("sectionVerdict", () => {
  it("is ready only when nothing is missing and everything was looked up", () => {
    expect(sectionVerdict({ title: "", findings: [f("ok"), f("optional")] })).toBe("ready");
    expect(sectionVerdict({ title: "", findings: [f("ok"), f("unknown")] })).toBe("unsure");
    expect(sectionVerdict({ title: "", findings: [f("unknown"), f("missing")] })).toBe("not ready");
  });
});

describe("report", () => {
  it("puts the verdict first, then each finding", () => {
    expect(report([{ title: "Test market", findings: [f("ok"), f("missing")] }])).toBe("Test market: not ready\n  OK           x: y\n  Missing      x: y");
  });
});

describe("addressFinding", () => {
  const dropped = "ERR Register tunnel error from server side error=\"Unauthorized: Tunnel not found\"";
  it("says whether the public address works, was dropped, or was never opened", () => {
    expect(addressFinding(null, "", false).status).toBe("optional");
    expect(addressFinding("a.trycloudflare.com", dropped, true).status).toBe("ok");
    expect(addressFinding("a.trycloudflare.com", dropped, false)).toMatchObject({ status: "missing", note: expect.stringContaining("npm run public opens a new address") });
    expect(addressFinding("a.trycloudflare.com", "", false).status).toBe("unknown");
  });
});
