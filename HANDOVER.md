# Handover: December 2026 upgrade

Branch `upgrade-2026-12`, made from `x402-market` (`631805f`). Local only, nothing pushed. Written 2026-12-23.

## What changed

1. **The real market works again for servers.** The seller renamed its providers (`vultr` → `cloud-a`,
   `digitalocean` → `cloud-b`, `runpod` → `gpu-pool`) and its plans. The app chose the operating system by the
   old names, so it sent none, and the seller refused such orders with error 400, before payment. The new names are
   known now, and an unknown one is looked up in the seller's own list (`lib/market/seller.ts`).
   Pooled GPUs are left out: the seller rents them for "AI deployments only".
2. **A paid machine is no longer lost when the seller does not answer** (Ethereum wallet on Base). The run used to say
   "did not deliver a machine". It now says that is not known, and offers **Look for my machine**: one free
   signature, and the rental continues if the machine is found.
3. **Payment status is more careful.** A cancelled authorization no longer counts as paid. A refusal after an
   unanswered try is "unknown", not "not charged". A machine destroyed while waiting ends the run at once.
4. **Payments made on Base are labelled Base**, not Solana.
5. **Packages:** `npm audit` went from 5 warnings (1 critical) to 0.
6. **Price quotes are fetched three at a time** (`collectQuotes` in `lib/market/run.ts`). Answers are written down in
   ranked order, so the choice, the limits (3 quotes, 8 failures) and the log are the same as one by one. The new code
   matched the old on 1,500 random simulated markets. Payment code is unchanged, and the retry at pay time still asks
   one by one.

The app has no AI prompts or model names, so there was nothing to move off Opus 5.5.

## Before and after

| | Before | After |
|---|---|---|
| Tests | 945 passed, 4 skipped | 966 passed, 4 skipped |
| `npm audit` | 5 | 0 |
| Real seller, free quote for a server | refused (400) | quoted, both providers (and one `cloud-a` GPU) |
| Quoting, real seller, 3 free quotes (one run each) | 14.4 s | 4.7 s |
| Quoting, simulated seller, 1 s per quote | 3.0 s | 1.0 s |
| The same, best region out of stock (5 quotes asked) | 5.0 s | 2.0 s |
| Solana rental on devnet, through the app | not run before the upgrade | passes |
| Base rental on Base Sepolia, through the app | stops at payment | stops at payment (no test USDC) |

## Not proven

- **No Base payment has ever settled.** The stand-in wallet `0xf821356Fef7B8E6B852771195c87913aA0fED801` holds no test
  USDC. The owner gets some at https://faucet.circle.com (Base Sepolia), then `npm run wallet:test:base`.
- No real-money purchase and no real MetaMask signature was made in this upgrade.
- "Look for my machine" was checked in the browser with a stand-in wallet and simulated server answers; the server side
  is covered by unit tests.
- Quoting three at a time was not run through the app in a browser, and no rental was made with it. It was checked with
  unit tests, the comparison above and free quotes from the real seller.
- The `revoke` and `visitor` variants of the wallet test were not run.

## Still open

- "Look for my machine" works only while that run is the page's current run. Later the purchase can only be dismissed.
- A run that is found again keeps its first Arweave record.
- "The same machine direct from Vultr" no longer appears for the real seller, because it hides who it resells. The
  comparison with other providers still works.
- The seller's order endpoint sometimes takes up to 60 s.
- Not decided: permanent hosting, per-wallet limits, SSH access for visitors, a refund rule.

## Next

1. Fund the stand-in wallet and prove the Base payment.
2. Run `npm run test:live` now and then: it is what caught the seller's rename. It needs the ANS servers running.
3. Larger updates left out: @x402/* 2.35, Next 16.5, React 19.3, @solana/kit 8.7, turbo-upload 0.7, TypeScript 7,
   ESLint 10.
4. `LAUNCH.md` is not committed. `config/ans/tl-root-keys.txt` stays uncommitted on purpose.
