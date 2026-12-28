/** What `npm run ready` says. Pure, so the wording and the exit code can be tested without a network. */

/** `ok` works; `missing` stops something; `unknown` could not be looked up just now; `optional` is not set up and need not be. */
export type Status = "ok" | "missing" | "unknown" | "optional";
export type Finding = { name: string; status: Status; note: string };
export type Section = { title: string; findings: Finding[] };

/** The smallest payment the seller asks for is $0.01, in millionths of a dollar. */
const SMALLEST_PAYMENT = BigInt(10_000);

const dollars = (atomic: bigint) => `$${(Number(atomic) / 1e6).toFixed(2)}`;

/** An agent wallet: `atomic` is its USDC in millionths, or null when the network did not answer. */
export function walletFinding(name: string, address: string, atomic: bigint | null, kind: "test USDC" | "USDC"): Finding {
  if (atomic === null) return { name, status: "unknown", note: `${address}: the balance could not be read just now` };
  // rounded down, so a wallet is never shown as holding more than it does
  const held = `${address} holds ${dollars(atomic - (atomic % BigInt(10_000)))} ${kind}`;
  return atomic < SMALLEST_PAYMENT ? { name, status: "missing", note: `${held}, too little for any rental` } : { name, status: "ok", note: held };
}

/** The public address: `host` is the one last opened (null: none), `log` the end of the tunnel's log, `answers` whether it was reached. */
export function addressFinding(host: string | null, log: string, answers: boolean): Finding {
  const name = "Public address";
  if (host === null) return { name, status: "optional", note: "not online; npm run public opens one" };
  if (answers) return { name, status: "ok", note: `https://${host} answers` };
  // Cloudflare forgets a free tunnel that lost its connection; the program keeps retrying, but the address is gone for good
  if (log.includes("Tunnel not found")) return { name, status: "missing", note: `Cloudflare dropped https://${host}; npm run public opens a new address` };
  return { name, status: "unknown", note: `https://${host} did not answer; if it stays that way, run npm run public again` };
}

const WORD: Record<Status, string> = { ok: "OK", missing: "Missing", unknown: "Not checked", optional: "Not set up" };

/** A section works only if nothing in it is missing; something that could not be looked up is said, never counted as working. */
export function sectionVerdict(section: Section): "ready" | "not ready" | "unsure" {
  if (section.findings.some((f) => f.status === "missing")) return "not ready";
  return section.findings.some((f) => f.status === "unknown") ? "unsure" : "ready";
}

const VERDICT = { ready: "ready", "not ready": "not ready", unsure: "could not be fully checked" } as const;

export function report(sections: Section[]): string {
  const width = Math.max(...Object.values(WORD).map((w) => w.length));
  return sections
    .map((s) => [`${s.title}: ${VERDICT[sectionVerdict(s)]}`, ...s.findings.map((f) => `  ${WORD[f.status].padEnd(width)}  ${f.name}: ${f.note}`)].join("\n"))
    .join("\n\n");
}
