import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base58Encode, signerFromSecret } from "./auth";
import { NETWORKS } from "./guard";
import { SELLERS, SellerClient } from "./seller";

// Free calls only: GETs and an unpaid quote. Keys are generated here, never read from the environment.
const live = process.env.BURN402_LIVE_MARKET === "1";

function sshString(b: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(b.length);
  return Buffer.concat([len, b]);
}

function throwawayKeys() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = Buffer.from(privateKey.export({ format: "jwk" }).d as string, "base64url");
  const pub = Buffer.from(publicKey.export({ format: "jwk" }).x as string, "base64url");
  const sshBlob = Buffer.concat([sshString(Buffer.from("ssh-ed25519")), sshString(pub)]);
  return { secret: base58Encode(new Uint8Array([...seed, ...pub])), sshPublicKey: `ssh-ed25519 ${sshBlob.toString("base64")}` };
}

describe.skipIf(!live)("x402layer live (free calls only)", () => {
  // Plans are picked by price, not by name: the seller renames them.
  it("lists plans and gives a firm quote for the cheapest server of every provider", async () => {
    const client = new SellerClient(SELLERS.real);
    const { offers } = await client.catalog();
    console.log(`live: ${offers.length} offers`);
    expect(offers.length).toBeGreaterThan(50);
    const cheapest = new Map<string, (typeof offers)[number]>();
    for (const o of offers.filter((o) => o.kind === "cpu" && o.rentable && o.inStock && o.regions.length > 0)) {
      if (o.hourlyUsd < (cheapest.get(o.provider)?.hourlyUsd ?? Infinity)) cheapest.set(o.provider, o);
    }
    expect(cheapest.size).toBeGreaterThan(0);

    await Promise.all(
      [...cheapest.values()].map(async (offer) => {
        const quote = await client.quote({ offer, regions: offer.regions, hours: 1, estimateUsd: offer.hourlyUsd }, offer.regions[0], {
          sshPublicKey: throwawayKeys().sshPublicKey,
          maxTotalUsd: 0.05,
        });
        console.log(`live: ${offer.id} (${offer.provider}) quote ${quote.atomic} atomic ($${quote.amountUsd}) on ${quote.accepts.network}`);
        expect(quote.accepts.network).toBe(NETWORKS.real.caip2);
        expect(quote.accepts.asset).toBe(NETWORKS.real.usdc);
        expect(quote.amountUsd).toBeGreaterThanOrEqual(0.005);
        expect(quote.amountUsd).toBeLessThanOrEqual(0.05);
      }),
    );
  }, 90_000);

  it("accepts a signed instance list from a fresh wallet", async () => {
    const client = new SellerClient(SELLERS.real, { signer: await signerFromSecret(throwawayKeys().secret) });
    const list = await client.instances();
    console.log(`live: signed instance list returned ${list.length} instances`);
    expect(Array.isArray(list)).toBe(true);
  }, 30_000);
});
