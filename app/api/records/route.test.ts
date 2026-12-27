import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "./route";

const HOUR = 60 * 60_000;
const root = process.cwd();
let dir: string;

/** One request to a server that has just started in an empty folder, with an older list on disk or none. */
async function get(savedAt: number | null, fetched: () => Promise<Response>) {
  if (savedAt !== null) writeFileSync(join(dir, ".burn402", "records-testnet.json"), JSON.stringify({ at: savedAt, body: { network: "testnet", readAt: savedAt, records: [{ id: "old" }] } }));
  const fetchMock = vi.fn(fetched);
  vi.stubGlobal("fetch", fetchMock);
  const response = await GET(new Request("http://localhost:3000/api/records?network=testnet", { headers: { host: "localhost:3000" } }));
  return { status: response.status, body: (await response.json()) as { error?: string; readAt?: number; records?: { id: string }[] }, asked: fetchMock.mock.calls.length };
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
  expect(body.records).toEqual([{ id: "old" }]);
  expect(body.readAt).toBe(at);
  expect(body.error).toContain("504");
});

test("with no older list, a failed read is an error and no records", async () => {
  const { status, body } = await get(null, down);
  expect(status).toBe(200);
  expect(body.error).toContain("504");
  expect(body.records).toBeUndefined();
});

test("a fresh read that works replaces the old list", async () => {
  const { body } = await get(Date.now() - 7 * HOUR, empty);
  expect(body.error).toBeUndefined();
  expect(body.records).toEqual([]);
});

test("a list under a minute old is sent without asking Arweave", async () => {
  const { body, asked } = await get(Date.now() - 5_000, down);
  expect(body.records).toEqual([{ id: "old" }]);
  expect(body.error).toBeUndefined();
  expect(asked).toBe(0);
});
