import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ArweaveGateway, ArweaveItem } from "./arweave";

const RECORD_ID = /^[A-Za-z0-9_-]{43}$/;
/** More at once is no faster: the gateway itself is the slow part. */
const AT_ONCE = 12;

/** Only something that reads as one of this app's records is kept, so a gateway's error page never is. */
function isRecord(data: Uint8Array): boolean {
  try {
    const { schema } = JSON.parse(new TextDecoder().decode(data)) as { schema?: unknown };
    return typeof schema === "string" && schema.startsWith("burn402/");
  } catch {
    return false;
  }
}

/**
 * A gateway for reading and checking many records. What is stored on Arweave never changes, so a record
 * downloaded once is kept in `dir` and not downloaded again; its signature is still checked on every read.
 * `items` are search results already in hand, so checking one of them does not search for it a second time.
 * A download that fails is tried once more.
 */
export function recordReader(gateway: ArweaveGateway, dir: string, items: readonly ArweaveItem[]): ArweaveGateway {
  const known = new Map(items.map((item) => [item.id, item]));
  let free = AT_ONCE;
  const waiting: (() => void)[] = [];
  const download = async (id: string): Promise<Uint8Array> => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await gateway.fetchData(id).catch(() => gateway.fetchData(id));
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
  return {
    ownerKey: gateway.ownerKey,
    upload: (data, tags) => gateway.upload(data, tags),
    query: (tags) => gateway.query(tags),
    item: async (id) => known.get(id) ?? gateway.item(id),
    async fetchData(id) {
      if (!RECORD_ID.test(id)) return download(id);
      const file = join(dir, `${id}.json`);
      try {
        const kept = new Uint8Array(readFileSync(file));
        if (isRecord(kept)) return kept;
      } catch {
        // not downloaded yet
      }
      const data = await download(id);
      if (isRecord(data)) {
        try {
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${file}.tmp`, data);
          renameSync(`${file}.tmp`, file);
        } catch {
          // it is downloaded again next time
        }
      }
      return data;
    },
  };
}
