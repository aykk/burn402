import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { arweaveAddress } from "@/lib/anchor";
import { kidFor, signJws, toCompact } from "@/lib/mandate";
import { GET } from "./route";

const runtime = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/demo/session", () => ({ getRuntime: async () => runtime.current }));

const HOUR = 60 * 60_000;
const root = process.cwd();
let dir: string;

const OLD = [{ id: "old", kind: "transaction", issuedAt: null, anchoredAt: null }];

/** One request to a server that has just started in an empty folder, with an older list on disk or none. */
async function get(savedAt: number | null, fetched: () => Promise<Response>) {
  if (savedAt !== null) writeFileSync(join(dir, ".burn402", "records-testnet.json"), JSON.stringify({ at: savedAt, body: { network: "testnet", readAt: savedAt, records: OLD } }));
  const fetchMock = vi.fn(fetched);
  vi.stubGlobal("fetch", fetchMock);
  const response = await GET(new Request("http://localhost:3000/api/records?network=testnet", { headers: { host: "localhost:3000" } }));
  return { status: response.status, body: (await response.json()) as { error?: string; readAt?: number; missing?: number; records?: { id: string; unlisted?: true }[] }, asked: fetchMock.mock.calls.length };
}

const down = async () => new Response("down", { status: 504 });
const empty = async () => Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges: [] } } });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "burn402-records-"));
  mkdirSync(join(dir, ".burn402"));
  mkdirSync(join(dir, "config", "ans"), { recursive: true });
  writeFileSync(join(dir, "config", "ans", "tl-root-keys.txt"), "");
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  (globalThis as unknown as { __burn402Records: Map<string, unknown> }).__burn402Records.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
  expect(process.cwd()).toBe(root);
});

test("a list too old to trust is still sent when the fresh read fails, with the error and its own date", async () => {
  const at = Date.now() - 7 * HOUR;
  const { status, body } = await get(at, down);
  expect(status).toBe(200);
  expect(body.records).toEqual(OLD);
  expect(body.readAt).toBe(at);
  expect(body.error).toContain("504");
});

test("with no older list, a failed read is an error and no records", async () => {
  const { status, body } = await get(null, down);
  expect(status).toBe(200);
  expect(body.error).toContain("504");
  expect(body.records).toBeUndefined();
});

const NEW = "n".repeat(43);
/** A gateway whose search lists one purchase record (its body cannot be read, which is that record's own failure). */
const one = async (_url?: unknown, init?: RequestInit) => {
  if (!init?.body) return new Response("", { status: 404 });
  const edges = String(init.body).includes("transaction-v1") ? [{ cursor: "c", node: { id: NEW, owner: { key: "k" }, tags: [], block: null } }] : [];
  return Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges } } });
};
const again = async () => (await (await GET(new Request("http://localhost:3000/api/records?network=testnet", { headers: { host: "localhost:3000" } }))).json()) as { error?: string; missing?: number; records?: { id: string; unlisted?: true }[] };
const onDisk = () => JSON.parse(readFileSync(join(dir, ".burn402", "records-testnet.json"), "utf8")) as { body: { records: { id: string }[] } };

test("a fresh read that works adds to the old list, and says how many the search left out", async () => {
  const { body } = await get(Date.now() - 7 * HOUR, one as () => Promise<Response>);
  expect(body.error).toBeUndefined();
  expect(body.records!.map((r) => [r.id, r.unlisted])).toEqual([[NEW, undefined], ["old", true]]);
  expect(body.missing).toBe(1);
  expect(onDisk().body.records.map((r) => r.id)).toEqual([NEW, "old"]);
});

test("a blank answer does not wipe the old list, in memory or on disk", async () => {
  const { body } = await get(Date.now() - 7 * HOUR, empty);
  expect(body.error).toBeUndefined();
  expect(body.records!.map((r) => r.id)).toEqual(["old"]);
  expect(body.missing).toBe(1);
  expect(onDisk().body.records.map((r) => r.id)).toEqual(["old"]);
});

test("a kept record that cannot be checked again is no longer called verified", async () => {
  writeFileSync(join(dir, ".burn402", "records-testnet.json"), JSON.stringify({ at: Date.now() - 7 * HOUR, body: { network: "testnet", records: [{ ...OLD[0], verified: true, steps: [] }] } }));
  vi.stubGlobal("fetch", empty);
  const [kept] = (await again()).records as unknown as { verified: boolean; steps: { unreachable?: true }[] }[];
  expect(kept.verified).toBe(false);
  expect(kept.steps.map((s) => s.unreachable)).toEqual([true]);
});

test("a blank answer with no older list is an empty list, not an error", async () => {
  const { body } = await get(null, empty);
  expect(body.error).toBeUndefined();
  expect(body.records).toEqual([]);
});

test("a read that fails behind a recent list is reported to the next visitor, until one works", async () => {
  const { body } = await get(Date.now() - 2 * 60_000, down);
  expect(body.records).toEqual(OLD);
  expect(body.error).toBeUndefined();
  await vi.waitFor(async () => {
    const next = await again();
    expect(next.error).toContain("504");
    expect(next.records).toEqual(OLD);
  });
  vi.stubGlobal("fetch", one);
  await vi.waitFor(async () => {
    const next = await again();
    expect(next.error).toBeUndefined();
    expect(next.records!.map((r) => r.id)).toEqual([NEW, "old"]);
  });
});

test("a record the search lists again is shown once and not counted as left out", async () => {
  mkdirSync(join(dir, ".burn402"), { recursive: true });
  writeFileSync(join(dir, ".burn402", "records-testnet.json"), JSON.stringify({ at: Date.now() - 7 * HOUR, body: { network: "testnet", records: [{ ...OLD[0], id: NEW }] } }));
  vi.stubGlobal("fetch", one);
  const next = await again();
  expect(next.records!.map((r) => r.id)).toEqual([NEW]);
  expect(next.missing).toBe(0);
});

test("a list under a minute old is sent without asking Arweave", async () => {
  const { body, asked } = await get(Date.now() - 5_000, down);
  expect(body.records).toEqual(OLD);
  expect(body.error).toBeUndefined();
  expect(asked).toBe(0);
});

/** An agent with its own key. */
async function agent(name: string) {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const publicJwk = await exportJWK(publicKey);
  return { name, publicJwk, privateJwk: await exportJWK(privateKey), key: { kid: await kidFor(publicJwk), privateKey } };
}

test("a purchase record is verified only when its text, its signer and its uploader are all right, and a malformed one harms no other", async () => {
  const [broker, ops, other] = await Promise.all(["broker", "ops", "other"].map((n) => agent(`ans://v1.0.0.${n}.burn402.xyz`)));
  const everyone = [broker, ops, other];
  runtime.current = { actors: { broker, ops }, directory: { resolve: async (iss: string) => ({ keys: everyone.filter((a) => a.name === iss).map((a) => a.publicJwk) }) } };

  const facts = { at: 1798394400, subject: ops.name, plan: "vc2-1c-1gb", outcome: "accepted", usd: 0.01, reason: null, tx: "real" };
  const record = async (by: typeof broker, change: object = {}) => {
    const transaction = { iss: by.name, ...facts };
    const jws = toCompact(await signJws(transaction, by.key as never, "transaction+jws"));
    return { schema: "burn402/transaction-v1", transaction: { ...transaction, ...change }, jws };
  };
  const id = (n: number) => String(n).padEnd(43, "x");
  const stored: { id: string; body: object; from: typeof broker; schema?: string }[] = [
    { id: id(1), body: await record(broker), from: broker },
    { id: id(2), body: await record(ops), from: broker },
    { id: id(3), body: await record(broker, { usd: 5000, tx: "forged" }), from: broker },
    { id: id(4), body: await record(other), from: broker },
    { id: id(5), body: await record(broker), from: other },
    { id: id(6), body: await record(broker, { subject: { a: 1 }, at: 1e300 }), from: other },
    { id: id(7), body: { ...(await record(broker)), transaction: undefined }, from: broker },
  ];
  const fetched = async (input?: unknown, init?: RequestInit) => {
    const hit = stored.find((r) => String(input).includes(r.id));
    if (hit) return Response.json(hit.body);
    const wants = String(init?.body).includes("transaction-v1");
    const edges = wants
      ? stored.map((r) => ({ cursor: r.id, node: { id: r.id, owner: { key: "<not-found>", address: arweaveAddress(r.from.publicJwk.x!) }, tags: [], block: null } }))
      : [];
    return Response.json({ data: { transactions: { pageInfo: { hasNextPage: false }, edges } } });
  };
  const { body } = await get(null, fetched as () => Promise<Response>);
  expect(body.error).toBeUndefined();
  const all = body.records as unknown as { id: string; verified: boolean; subject: unknown; issuedAt: unknown; steps: { name: string; ok: boolean }[] }[];
  const result = Object.fromEntries(all.map((r) => [r.id[0], r.verified || r.steps.find((s) => !s.ok)?.name]));
  expect(result).toEqual({ 1: true, 2: true, 3: "signed text", 4: "signer", 5: "arweave owner", 6: "signed text", 7: "signed text" });
  const odd = all.find((r) => r.id === id(6))!;
  expect([odd.subject, odd.issuedAt]).toEqual([null, null]);

  // the search then leaves them all out: each is kept and checked again, not shown with its old result
  const recheck = async () => {
    const file = join(dir, ".burn402", "records-testnet.json");
    const kept = JSON.parse(readFileSync(file, "utf8")) as object;
    writeFileSync(file, JSON.stringify({ ...kept, at: Date.now() - 7 * HOUR }));
    (globalThis as unknown as { __burn402Records: Map<string, unknown> }).__burn402Records.clear();
    vi.stubGlobal("fetch", empty);
    const next = await again();
    expect(next.missing).toBe(stored.length);
    return Object.fromEntries((next.records as unknown as typeof all).map((r) => [r.id[0], r.verified || r.steps.find((s) => !s.ok)?.name]));
  };
  expect(await recheck()).toEqual(result);
  everyone.splice(everyone.indexOf(ops), 1); // the log no longer knows this signer
  expect((await recheck())[2]).toBe("signature");
});
