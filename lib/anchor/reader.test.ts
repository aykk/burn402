import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ArweaveGateway, ArweaveItem } from "./arweave";
import { recordReader } from "./reader";

const ID = "A".repeat(43);
const item: ArweaveItem = { id: ID, ownerKey: "k", ownerAddress: null, tags: [], blockAt: null };
const bytes = (text: string) => new TextEncoder().encode(text);
const RECORD = bytes(JSON.stringify({ schema: "burn402/transaction-v1" }));

function stub(fetchData: (id: string) => Promise<Uint8Array>) {
  const calls = { fetched: 0, searched: 0 };
  const gateway: ArweaveGateway = {
    ownerKey: null,
    upload: async () => ({ id: "x", ownerKey: "k" }),
    query: async () => [],
    item: async () => (calls.searched++, null),
    fetchData: (id) => (calls.fetched++, fetchData(id)),
  };
  return { gateway, calls };
}

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "burn402-reader-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("recordReader", () => {
  it("downloads a record once, also for a later reader", async () => {
    const { gateway, calls } = stub(async () => RECORD);
    expect(await recordReader(gateway, dir, []).fetchData(ID)).toEqual(RECORD);
    expect(await recordReader(gateway, dir, []).fetchData(ID)).toEqual(RECORD);
    expect(calls.fetched).toBe(1);
  });

  it("does not keep a gateway's error page", async () => {
    const { gateway, calls } = stub(async () => bytes("<html>busy</html>"));
    await recordReader(gateway, dir, []).fetchData(ID);
    await recordReader(gateway, dir, []).fetchData(ID);
    expect(calls.fetched).toBe(2);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("downloads again when the kept file is damaged", async () => {
    writeFileSync(join(dir, `${ID}.json`), '{"schema":"burn4');
    const { gateway } = stub(async () => RECORD);
    expect(await recordReader(gateway, dir, []).fetchData(ID)).toEqual(RECORD);
  });

  it("never turns an id that is not a record id into a file", async () => {
    const { gateway } = stub(async () => RECORD);
    await recordReader(gateway, join(dir, "in"), []).fetchData("../out");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("tries a failed download once more, then gives the error", async () => {
    let n = 0;
    const once = stub(async () => {
      if (n++ === 0) throw new Error("fetch failed");
      return RECORD;
    });
    expect(await recordReader(once.gateway, dir, []).fetchData(ID)).toEqual(RECORD);
    const never = stub(async () => Promise.reject(new Error("fetch failed")));
    await expect(recordReader(never.gateway, dir, []).fetchData("B".repeat(43))).rejects.toThrow("fetch failed");
    expect(never.calls.fetched).toBe(2);
  });

  it("does not search again for an item it was given", async () => {
    const { gateway, calls } = stub(async () => RECORD);
    const reader = recordReader(gateway, dir, [item]);
    expect(await reader.item(ID)).toBe(item);
    expect(await reader.item("other")).toBeNull();
    expect(calls.searched).toBe(1);
  });

  it("downloads at most 12 at a time, and all of them", async () => {
    let now = 0;
    let most = 0;
    const { gateway } = stub(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 1));
      now--;
      return RECORD;
    });
    const reader = recordReader(gateway, dir, []);
    const ids = Array.from({ length: 40 }, (_, i) => String(i).padStart(43, "x"));
    expect(await Promise.all(ids.map((id) => reader.fetchData(id)))).toHaveLength(40);
    expect(most).toBe(12);
  });
});
