import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fetchMarketPrices, PRICE_URLS, type PriceCache } from "./fetch";

const read = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");
const BODIES: Record<string, string> = {
  vultr: read("vultr.sample.json"),
  vast: read("vast.sample.json"),
  runpod: read("runpod.sample.json"),
  akash: read("akash.sample.json"),
};

type Call = { url: string; init: RequestInit | undefined };
type Answer = Response | "hang" | Error;

const sourceOf = (url: string) => (url.includes("vultr") ? "vultr" : url.includes("vast") ? "vast" : url.includes("runpod") ? "runpod" : "akash");

/** A fetch that answers each source from the fixtures unless `answers` overrides it. Hanging requests honor the abort signal. */
function fakeFetch(answers: Partial<Record<string, () => Answer>> = {}) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const a = answers[sourceOf(url)]?.() ?? new Response(BODIES[sourceOf(url)], { status: 200, headers: { "content-type": "application/json" } });
    if (a instanceof Error) throw a;
    if (a === "hang") {
      return new Promise<Response>((_, reject) => {
        const s = init?.signal;
        s?.addEventListener("abort", () => reject(s.reason));
      });
    }
    return a;
  }) as typeof fetch;
  return { f, calls };
}

/** requests in one read of every source */
const READS = Object.values(PRICE_URLS).flat().length;

const fresh = (): PriceCache => ({ entry: null });

describe("fetchMarketPrices", () => {
  it("reads all four sources in parallel and reports each", async () => {
    const { f, calls } = fakeFetch();
    const r = await fetchMarketPrices({ fetch: f, cache: fresh(), now: () => 5 });
    expect(r.asOf).toBe(5);
    expect(r.sources.map((s) => [s.source, s.ok, s.note])).toEqual([
      ["vultr", true, null],
      ["vast", true, null],
      ["runpod", true, null],
      ["akash", true, null],
    ]);
    expect(r.sources.every((s) => s.count > 0)).toBe(true);
    expect(r.prices.length).toBe(r.sources.reduce((n, s) => n + s.count, 0));
    expect(new Set(r.prices.map((p) => p.source))).toEqual(new Set(["vultr", "vast", "runpod", "akash"]));
    expect(calls.map((c) => c.url).sort()).toEqual(Object.values(PRICE_URLS).flat().sort());
  });

  it("sends only an accept header (and the JSON body to RunPod): no cookies, nothing identifying", async () => {
    const { f, calls } = fakeFetch();
    await fetchMarketPrices({ fetch: f, cache: fresh() });
    for (const c of calls) {
      const h = new Headers(c.init?.headers);
      const names = [...h.keys()].sort();
      if (c.url.includes("runpod")) {
        expect(c.init?.method).toBe("POST");
        expect(names).toEqual(["accept", "content-type"]);
        expect(JSON.parse(String(c.init?.body))).toEqual({
          query:
            "{ gpuTypes { id displayName memoryInGb communityPrice securePrice communitySpotPrice secureSpotPrice communityCloud secureCloud community: lowestPrice(input: { gpuCount: 1, secureCloud: false }) { stockStatus } secure: lowestPrice(input: { gpuCount: 1, secureCloud: true }) { stockStatus } } }",
        });
      } else {
        expect(c.init?.method).toBe("GET");
        expect(names).toEqual(["accept"]);
        expect(c.init?.body).toBeUndefined();
      }
      expect(h.get("accept")).toBe("application/json");
      expect(c.init?.credentials).toBe("omit");
      expect(c.init?.redirect).toBe("error");
      expect(c.init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("reads Vast.ai in the same five bands of GPU memory every time, so a large GPU is seen and the size asked for is never sent", async () => {
    const { f, calls } = fakeFetch();
    await fetchMarketPrices({ fetch: f, cache: fresh() });
    const queries = calls.filter((c) => c.url.includes("vast")).map((c) => JSON.parse(new URL(c.url).searchParams.get("q")!));
    expect(queries.map((q) => q.gpu_ram)).toEqual([{ lt: 20480 }, { gte: 20480, lt: 30720 }, { gte: 30720, lt: 45056 }, { gte: 45056, lt: 79872 }, { gte: 79872 }]);
    for (const q of queries) expect(q).toEqual({ rentable: { eq: true }, verified: { eq: true }, num_gpus: { eq: 1 }, gpu_ram: q.gpu_ram, order: [["dph_total", "asc"]], limit: 64 });
  });

  /** Vast.ai answers by the band's lower bound in GB (0 for the first). */
  const byBand = (answer: (from: number) => Answer) => {
    const base = fakeFetch().f;
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.includes("vast")) return base(input, init);
      const a = answer((JSON.parse(new URL(url).searchParams.get("q")!).gpu_ram.gte ?? 0) / 1024);
      if (a instanceof Error) throw a;
      return a as Response;
    }) as typeof fetch;
  };
  const host = (gb: number) => ({ gpu_name: `GPU ${gb}`, gpu_ram: gb * 1024, cpu_ram: 65536, cpu_cores_effective: 16, dph_total: gb / 100 });

  it("puts the bands together; an empty band is not a failure", async () => {
    const r = await fetchMarketPrices({ fetch: byBand((from) => Response.json({ offers: from === 30 ? [] : [host(from + 2)] })), cache: fresh() });
    expect(r.prices.filter((p) => p.source === "vast").map((p) => p.vramGb)).toEqual([2, 22, 46, 80]);
    expect(r.sources[1]).toMatchObject({ source: "vast", ok: true, count: 4, note: null });
  });

  it("one band that fails or cannot be read fails Vast.ai, so a wrong cheapest is never shown", async () => {
    for (const [bad, note] of [
      [() => new Response("busy", { status: 429 }), "answered HTTP 429"],
      [() => new Error("ECONNREFUSED"), "could not be reached"],
      [() => Response.json({ offers: "nope" }), "sent something this app could not read"],
    ] as const) {
      const r = await fetchMarketPrices({ fetch: byBand((from) => (from === 78 ? bad() : Response.json({ offers: [host(from + 2)] }))), cache: fresh() });
      expect(r.sources[1]).toMatchObject({ source: "vast", ok: false, count: 0, note });
      expect(r.prices.some((p) => p.source === "vast")).toBe(false);
    }
  });

  it("a slow, failing, oversized or unreadable source is reported and gives no prices; the rest still count", async () => {
    const { f } = fakeFetch({
      vultr: () => "hang",
      vast: () => new Response("busy", { status: 503 }),
      runpod: () => new Response("x".repeat(2 * 1024 * 1024 + 1), { status: 200 }),
      akash: () => new Response("<html>", { status: 200 }),
    });
    const r = await fetchMarketPrices({ fetch: f, cache: fresh(), timeoutMs: 30 });
    expect(r.sources.map((s) => [s.source, s.ok, s.count, s.note])).toEqual([
      ["vultr", false, 0, "did not answer in time"],
      ["vast", false, 0, "answered HTTP 503"],
      ["runpod", false, 0, "sent something this app could not read"],
      ["akash", false, 0, "sent something this app could not read"],
    ]);
    expect(r.prices).toEqual([]);

    const mixed = await fetchMarketPrices({ fetch: fakeFetch({ vast: () => new Error("ECONNREFUSED"), akash: () => new Response('{"models":"nope"}') }).f, cache: fresh() });
    expect(mixed.sources.map((s) => [s.source, s.ok, s.note])).toEqual([
      ["vultr", true, null],
      ["vast", false, "could not be reached"],
      ["runpod", true, null],
      ["akash", false, "sent something this app could not read"],
    ]);
    expect(mixed.prices.some((p) => p.source === "vast" || p.source === "akash")).toBe(false);
  });

  it("RunPod answering with nothing in stock is read, with a note, not reported as unreadable", async () => {
    const outOfStock = { data: { gpuTypes: [{ id: "NVIDIA RTX A4000", displayName: "RTX A4000", memoryInGb: 16, communityPrice: 0.17, securePrice: 0.25, communityCloud: true, secureCloud: true, community: { stockStatus: null }, secure: { stockStatus: null } }] } };
    const r = await fetchMarketPrices({ fetch: fakeFetch({ runpod: () => new Response(JSON.stringify(outOfStock)) }).f, cache: fresh() });
    expect(r.sources[2]).toEqual({ source: "runpod", label: "RunPod (direct)", ok: true, count: 0, note: "has nothing in stock right now" });
    expect(r.prices.some((p) => p.source === "runpod")).toBe(false);
    // an answer with no GPU types at all is still not readable
    const none = await fetchMarketPrices({ fetch: fakeFetch({ runpod: () => new Response('{"data":{"gpuTypes":[]}}') }).f, cache: fresh() });
    expect(none.sources[2]).toMatchObject({ ok: false, note: "sent something this app could not read" });
  });

  it("a parser that throws is reported as unreadable, not unreachable", async () => {
    const { f } = fakeFetch(); // the vultr fixture parses fine; only the injected parser throws
    const r = await fetchMarketPrices({ fetch: f, cache: fresh(), parsers: { vultr: () => { throw new Error("boom"); } } });
    expect(r.sources[0]).toEqual({ source: "vultr", label: "Vultr (direct)", ok: false, count: 0, note: "sent something this app could not read" });
    expect(r.sources.slice(1).every((s) => s.ok)).toBe(true);
  });

  it("never throws, even when fetch throws synchronously", async () => {
    const f = (() => {
      throw new Error("boom");
    }) as unknown as typeof fetch;
    const r = await fetchMarketPrices({ fetch: f, cache: fresh() });
    expect(r.sources.every((s) => !s.ok && s.note === "could not be reached")).toBe(true);
  });

  it("caches one answer for 60 s, shares a request in flight, and asks again after", async () => {
    const cache = fresh();
    let t = 1_000;
    const { f, calls } = fakeFetch();
    const deps = { fetch: f, cache, now: () => t };
    const [a, b] = await Promise.all([fetchMarketPrices(deps), fetchMarketPrices(deps)]);
    expect(calls.length).toBe(READS);
    expect(b).toBe(a);
    t += 59_999;
    expect(await fetchMarketPrices(deps)).toBe(a);
    expect(calls.length).toBe(READS);
    t += 1;
    await fetchMarketPrices(deps);
    expect(calls.length).toBe(2 * READS);
  });

  it("does not keep an answer in which every source failed", async () => {
    const cache = fresh();
    const { f, calls } = fakeFetch({ vultr: () => new Error("x"), vast: () => new Error("x"), runpod: () => new Error("x"), akash: () => new Error("x") });
    await fetchMarketPrices({ fetch: f, cache });
    await fetchMarketPrices({ fetch: f, cache });
    expect(calls.length).toBe(2 * READS);
  });
});
