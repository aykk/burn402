import { isDeepStrictEqual } from "node:util";
import { ownedBy, type ArweaveItem } from "../anchor";

/**
 * What a good signature alone does not prove. Anyone can upload to Arweave, so a stranger could put a real
 * signature beside different text, sign with another agent's key, or upload a copy of a real record again.
 * Call this after the signature has been checked, with the payload the signature covers. Null means nothing is wrong.
 */
export function transactionProblem(options: {
  /** The readable copy stored beside the signature: this is what the page shows. */
  shown: unknown;
  signed: { payload: unknown; iss: string };
  item: Pick<ArweaveItem, "ownerKey" | "ownerAddress">;
  /** The agents that sign this app's purchase records. */
  signers: readonly string[];
  /** The public keys the identity log gives for the agent whose wallet uploads them. */
  uploaderKeys: readonly (string | undefined)[];
}): { name: string; detail: string } | null {
  if (!isDeepStrictEqual(options.shown, options.signed.payload)) return { name: "signed text", detail: "the text in this record is not the text that was signed" };
  if (!options.signers.includes(options.signed.iss)) return { name: "signer", detail: `signed by ${options.signed.iss}, which does not sign purchases for this app` };
  if (!options.uploaderKeys.some((key) => ownedBy(options.item, key))) return { name: "arweave owner", detail: "uploaded by a wallet that is not this app's" };
  return null;
}
