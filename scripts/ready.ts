// npm run ready: says in plain words what works on this computer and what is missing. It only reads: it pays
// nothing, signs nothing, starts nothing, and shows wallet addresses but never a key.
// Ends with code 1 when the test market or the real market cannot be used from here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { HttpTlSource, parseRootKeys, TransparencyLogDirectory, type DirectoryEntry } from "../lib/ans";
import { TurboGateway } from "../lib/anchor/arweave";
import { parsePlansFeed } from "../lib/market/catalog";
import { NETWORKS } from "../lib/market/guard";
import { baseReady, secretFor } from "../lib/market/session";
import type { MarketId } from "../lib/market/types";
import { addressFinding, report, sectionVerdict, walletFinding, type Finding, type Section } from "../lib/ready";
import { base58Decode } from "../lib/x402/client";

const RA = process.env.RA_URL ?? "http://localhost:18080";
const TL = process.env.TL_URL ?? "http://localhost:18081";
const TL_KEY = process.env.TL_API_KEY ?? "tl-internal-key";
const SELLER = "https://compute.x402layer.cc";
const WAIT_MS = 12_000;

const get = (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(WAIT_MS) });

/** Everything the wallet holds in USDC, in millionths; null when the network does not answer. */
async function usdc(market: MarketId, owner: string): Promise<bigint | null> {
  const { rpcUrl, usdc: mint } = NETWORKS[market];
  try {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }] });
    const answer = await (await get(rpcUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body })).json();
    const accounts = answer.result.value as { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[];
    return accounts.reduce((sum, a) => sum + BigInt(a.account.data.parsed.info.tokenAmount.amount), BigInt(0));
  } catch {
    return null;
  }
}

async function wallet(market: MarketId): Promise<Finding> {
  const name = "Agent wallet";
  const wanted = market === "test" ? "AGENT_SOLANA_SECRET_KEY" : "MAINNET_SOLANA_SECRET_KEY";
  const secret = secretFor(market);
  if (!secret) return { name, status: "missing", note: `${wanted} is not set in .env.local` };
  let owner: string;
  try {
    owner = (await createKeyPairSignerFromBytes(base58Decode(secret))).address;
  } catch {
    // the error itself is not shown: it could quote part of the key
    return { name, status: "missing", note: `${wanted} in .env.local is not a usable Solana key` };
  }
  const finding = walletFinding(name, owner, await usdc(market, owner), market === "test" ? "test USDC" : "USDC");
  // the real market is also paid from a connected wallet, so an empty agent wallet does not close it
  if (market === "real" && finding.status === "missing") return { ...finding, status: "optional", note: `${finding.note}; paying from a connected wallet still works` };
  return finding;
}

async function identity(): Promise<Finding[]> {
  const up = await Promise.all([RA, TL].map((url) => get(`${url}/v2/admin/ready`).then((r) => r.ok, () => false)));
  const services = "Identity services (ANS)";
  if (!up.every(Boolean)) return [{ name: services, status: "missing", note: "not running; npm run demo and npm run public start them" }];
  const running: Finding = { name: services, status: "ok", note: "running" };
  const name = "Agent identities";
  const again = "npm run demo registers them";
  if (!existsSync(".burn402/directory.json")) return [running, { name, status: "missing", note: `none registered; ${again}` }];
  try {
    const entries = JSON.parse(readFileSync(".burn402/directory.json", "utf8")) as Record<string, DirectoryEntry>;
    const rootKeys = parseRootKeys(readFileSync("config/ans/tl-root-keys.txt", "utf8"));
    const directory = new TransparencyLogDirectory({ source: new HttpTlSource(TL, TL_KEY), rootKeys, entries });
    const names = Object.keys(entries);
    const anchored = (await Promise.all(names.map((n) => directory.isAnchored(n)))).filter(Boolean).length;
    if (names.length > 0 && anchored === names.length) return [running, { name, status: "ok", note: `all ${names.length} registered` }];
    return [running, { name, status: "missing", note: `${anchored} of ${names.length} match the running services; ${again}` }];
  } catch {
    return [running, { name, status: "unknown", note: "could not be read just now" }];
  }
}

async function records(): Promise<Finding> {
  const network = process.env.BURN402_ARWEAVE_NETWORK === "production" ? "production" : "testnet";
  const name = `Record store (Arweave ${network})`;
  try {
    const url = `${new TurboGateway({ network }).gatewayUrl}/graphql`;
    const r = await get(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: "{ transactions(first: 1) { edges { node { id } } } }" }) });
    return r.ok ? { name, status: "ok", note: "answers" } : { name, status: "unknown", note: `answered with an error (${r.status}); records wait until it is back` };
  } catch {
    return { name, status: "unknown", note: "did not answer; records wait until it is back" };
  }
}

async function seller(): Promise<Finding> {
  const name = "Seller (x402layer)";
  try {
    // as long as the app itself waits: the seller is slow at times
    const r = await fetch(`${SELLER}/compute/plans`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return { name, status: "missing", note: `answered with an error (${r.status}); try again later` };
    const { offers } = parsePlansFeed(await r.json(), "x402layer");
    return offers.length > 0 ? { name, status: "ok", note: `lists ${offers.length} machines` } : { name, status: "missing", note: "lists no machines just now" };
  } catch {
    return { name, status: "unknown", note: "did not give an answer that could be read; try again" };
  }
}

/** Whether the app answers here; with the public launcher running it may answer "not allowed", which is still running. */
const site = () => get("http://127.0.0.1:3000/api/demo/state").then((r) => r.ok || r.status === 401 || r.status === 403, () => false);

/** A production build (npm start) keeps the test seller off unless told otherwise, and then the test market cannot work. */
const testSellerOff = () => get("http://127.0.0.1:3000/api/testseller/compute/plans").then((r) => r.status === 503, () => false);

function tunnel(): Finding {
  const name = "cloudflared";
  try {
    execFileSync("which", ["cloudflared"], { stdio: "ignore" });
    return { name, status: "ok", note: "installed" };
  } catch {
    return { name, status: "missing", note: "not installed; brew install cloudflared" };
  }
}

async function address(): Promise<Finding> {
  const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").trim() : "");
  const host = read(".burn402/public-host") || null;
  const answers = host !== null && (await get(`https://${host}/`).then((r) => r.ok, () => false));
  return addressFinding(host, read(".burn402/tunnel.log").split("\n").slice(-6).join("\n"), answers);
}

async function main() {
  if (!existsSync(".env.local")) {
    console.log("There is no .env.local file here. Copy env.example to .env.local and fill it in.");
    process.exit(1);
  }
  process.loadEnvFile(".env.local");

  const [ans, store, testWallet, realWallet, plans, app, sellerOff, online] = await Promise.all([identity(), records(), wallet("test"), wallet("real"), seller(), site(), testSellerOff(), address()]);
  const receiver: Finding = process.env.SOLANA_RECEIVER_ADDRESS
    ? { name: "Test seller's address", status: "ok", note: "set" }
    : { name: "Test seller's address", status: "missing", note: "SOLANA_RECEIVER_ADDRESS is not set in .env.local" };
  const switchedOff: Finding[] = sellerOff && process.env.SOLANA_RECEIVER_ADDRESS
    ? [{ name: "Test seller in the running app", status: "missing", note: "off; stop the app and start it with BURN402_TEST_SELLER=1 npm start" }]
    : [];
  const base: Finding = baseReady().test
    ? { name: "Paying from an Ethereum wallet", status: "ok", note: "the test seller has an address on Base's test network" }
    : { name: "Paying from an Ethereum wallet", status: "optional", note: "BASE_RECEIVER_ADDRESS is not set; Solana wallets still work" };
  const visitors: Finding = process.env.PUBLIC_MAINNET_SOLANA_SECRET_KEY
    ? { name: "Real rentals for visitors", status: "ok", note: "their own agent key is set; still off unless you start with --real" }
    : { name: "Real rentals for visitors", status: "optional", note: "PUBLIC_MAINNET_SOLANA_SECRET_KEY is not set, so --real is refused" };

  const sections: Section[] = [
    { title: "Test market (test money, simulated machines)", findings: [testWallet, receiver, ...switchedOff, base] },
    { title: "Real market (real money)", findings: [plans, realWallet] },
    { title: "Purchase records (a rental works without them)", findings: [...ans, store] },
    { title: "Public site (npm run public)", findings: [tunnel(), online, visitors] },
  ];
  console.log(report(sections));
  console.log(`\nThe app is ${app ? "running on http://127.0.0.1:3000" : "not running; npm run demo starts it"}.`);
  console.log("This only looks. It does not prove a payment goes through: npm run wallet:test does that with test money.");
  process.exit(sections.slice(0, 2).some((s) => sectionVerdict(s) === "not ready") ? 1 : 0);
}

main().catch((error) => {
  console.error(`The check itself failed: ${(error as Error).message}`);
  process.exit(2);
});
