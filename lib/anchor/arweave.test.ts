import { afterEach, describe, expect, it, vi } from "vitest";
import { TurboGateway } from "./arweave";

const edge = (n: number) => ({ cursor: `c${n}`, node: { id: `id${n}`, owner: { key: "k", address: "a" }, block: { timestamp: n }, tags: [] } });
const page = (edges: unknown[], hasNextPage?: boolean) => Response.json({ data: { transactions: { pageInfo: { hasNextPage }, edges } } });

function answers(...responses: (Response | Error)[]) {
  const asked: { first: number; after: string | null }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    asked.push((JSON.parse(init.body as string) as { variables: { first: number; after: string | null } }).variables);
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("TurboGateway.query", () => {
  const gateway = new TurboGateway({ network: "testnet" });
  const tags = [{ name: "App-Name", value: "burn402" }];

  it("reads every page, so the newest records are not left out past 100", async () => {
    const asked = answers(page([edge(1), edge(2)], true), page([edge(2), edge(3)], true), page([edge(4)], false));
    expect((await gateway.query(tags)).map((i) => i.id)).toEqual(["id1", "id2", "id3", "id4"]);
    expect(asked.map((a) => a.after)).toEqual([null, "c2", "c3"]);
  });

  it("asks once when there is one page", async () => {
    const asked = answers(page([edge(1)]));
    expect(await gateway.query(tags)).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  it("fails when a later page fails, instead of answering with part of the list", async () => {
    answers(page([edge(1)], true), new Response("", { status: 504 }));
    await expect(gateway.query(tags)).rejects.toThrow("graphql HTTP 504");
  });

  it("fails when the gateway keeps repeating a page", async () => {
    answers(page([edge(1)], true), page([edge(1)], true));
    await expect(gateway.query(tags)).rejects.toThrow("repeated a page");
  });

  it("fails when an answer holds no list, instead of reading it as no records", async () => {
    answers(Response.json({ data: { transactions: null } }), Response.json({}));
    await expect(gateway.query(tags)).rejects.toThrow("no list of records");
    await expect(gateway.query(tags)).rejects.toThrow("no list of records");
  });

  it("says a connection that hangs timed out", async () => {
    answers(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    await expect(gateway.query(tags)).rejects.toThrow(/^The operation timed out$/);
  });
});
