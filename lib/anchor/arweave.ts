import { createHash } from "node:crypto";
import { TurboUpload, PRODUCTION, TESTNET } from "@ardrive/turbo-upload";
import type { JWK } from "jose";

export type ArweaveTag = { name: string; value: string };

export type ArweaveItem = {
  id: string;
  ownerKey: string;
  ownerAddress: string | null;
  tags: ArweaveTag[];
  blockAt: number | null;
};

// an Arweave address is the sha256 of the raw signing key
export function arweaveAddress(publicKey: string): string {
  return createHash("sha256").update(Buffer.from(publicKey, "base64url")).digest("base64url").replace(/=+$/, "");
}

// gateways do not always serve owner.key for bundled items, answering
// "<not-found>" while still serving owner.address, so match on either
export function ownedBy(item: Pick<ArweaveItem, "ownerKey" | "ownerAddress">, publicKey: string | undefined): boolean {
  if (!publicKey) return false;
  if (item.ownerKey === publicKey) return true;
  return item.ownerAddress !== null && item.ownerAddress === arweaveAddress(publicKey);
}

export interface ArweaveGateway {
  readonly ownerKey: string | null;
  upload(data: Uint8Array, tags: ArweaveTag[]): Promise<{ id: string; ownerKey: string }>;
  query(tags: ArweaveTag[]): Promise<ArweaveItem[]>;
  item(id: string): Promise<ArweaveItem | null>;
  fetchData(id: string): Promise<Uint8Array>;
}

export type Network = "testnet" | "production";

const PAGE = 100;
/** Far more than this app writes. Past it a search fails rather than leave records out without saying so. */
const MAX_PAGES = 100;
/** The gateway gives up on a slow search itself after 20 to 35 seconds; these only end a connection that hangs. */
const SEARCH_TIMEOUT_MS = 45_000;
const BODY_TIMEOUT_MS = 45_000;

type SearchPage = { items: ArweaveItem[]; next: string | null };

async function timed(url: string, ms: number, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (error) {
    if ((error as Error).name === "TimeoutError") throw new Error("The operation timed out");
    throw error;
  }
}

export function ed25519SecretKey(privateJwk: JWK): Buffer {
  if (privateJwk.kty !== "OKP" || privateJwk.crv !== "Ed25519" || !privateJwk.d || !privateJwk.x) {
    throw new Error("an Ed25519 private JWK is required to sign Arweave items");
  }
  return Buffer.concat([Buffer.from(privateJwk.d, "base64url"), Buffer.from(privateJwk.x, "base64url")]);
}

export class TurboGateway implements ArweaveGateway {
  readonly network: Network;
  readonly gatewayUrl: string;
  readonly ownerKey: string | null;
  private readonly client: TurboUpload | null;

  constructor(options: { network: Network; privateJwk?: JWK; gatewayUrl?: string }) {
    const env = options.network === "production" ? PRODUCTION : TESTNET;
    this.network = options.network;
    this.gatewayUrl = (options.gatewayUrl ?? env.gatewayUrl).replace(/\/$/, "");
    this.client = options.privateJwk
      ? new TurboUpload({ jwk: ed25519SecretKey(options.privateJwk), token: "solana", uploadUrl: env.uploadUrl, paymentUrl: env.paymentUrl })
      : null;
    this.ownerKey = this.client ? this.client.owner.toString("base64url") : null;
  }

  async upload(data: Uint8Array, tags: ArweaveTag[]): Promise<{ id: string; ownerKey: string }> {
    if (!this.client) throw new Error("this gateway was created without a signing key");
    const result = await this.client.upload({ data: Buffer.from(data), tags });
    return { id: result.id, ownerKey: this.client.owner.toString("base64url") };
  }

  /** Every item with these tags, oldest first. The gateway answers at most 100 at a time, so this reads page after page. */
  async query(tags: ArweaveTag[]): Promise<ArweaveItem[]> {
    const filter = tags.map((t) => ({ name: t.name, values: [t.value] }));
    const items = new Map<string, ArweaveItem>();
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const found: SearchPage = await this.graphql(
        "query($tags: [TagFilter!], $first: Int, $after: String) { transactions(tags: $tags, first: $first, after: $after, sort: HEIGHT_ASC) { pageInfo { hasNextPage } edges { cursor node { id owner { key address } block { timestamp } tags { name value } } } } }",
        { tags: filter, first: PAGE, after },
      );
      for (const item of found.items) items.set(item.id, item);
      if (found.next === null) return [...items.values()];
      if (found.next === after) throw new Error("graphql error: the gateway repeated a page");
      after = found.next;
    }
    throw new Error(`graphql error: more than ${MAX_PAGES * PAGE} records`);
  }

  async item(id: string): Promise<ArweaveItem | null> {
    const { items } = await this.graphql("query($ids: [ID!]) { transactions(ids: $ids) { edges { node { id owner { key address } block { timestamp } tags { name value } } } } }", { ids: [id] });
    return items[0] ?? null;
  }

  private async graphql(query: string, variables: Record<string, unknown>): Promise<SearchPage> {
    const response = await timed(`${this.gatewayUrl}/graphql`, SEARCH_TIMEOUT_MS, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) throw new Error(`graphql HTTP ${response.status}`);
    const body = (await response.json()) as {
      data?: {
        transactions?: {
          pageInfo?: { hasNextPage?: boolean };
          edges?: { cursor?: string; node: { id: string; owner: { key: string; address?: string }; block: { timestamp: number } | null; tags: ArweaveTag[] } }[];
        };
      };
      errors?: unknown;
    };
    if (body.errors) throw new Error(`graphql error: ${JSON.stringify(body.errors).slice(0, 300)}`);
    const found = body.data?.transactions;
    // an answer with no list in it is not an answer of "none"
    if (!Array.isArray(found?.edges)) throw new Error("graphql error: the answer held no list of records");
    const edges = found.edges;
    return {
      items: edges.map(({ node }) => ({
        id: node.id,
        ownerKey: node.owner.key,
        ownerAddress: node.owner.address ?? null,
        tags: node.tags ?? [],
        blockAt: node.block?.timestamp ?? null,
      })),
      next: found.pageInfo?.hasNextPage === true ? (edges.at(-1)?.cursor ?? null) : null,
    };
  }

  async fetchData(id: string): Promise<Uint8Array> {
    const response = await timed(`${this.gatewayUrl}/${encodeURIComponent(id)}`, BODY_TIMEOUT_MS, { redirect: "follow" });
    if (!response.ok) throw new Error(`fetch ${id}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}
