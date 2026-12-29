# Handover: December 2026 upgrade

Branch `upgrade-2026-12`, made from `x402-market` (`631805f`). Pushed on 2026-12-28 with a pull request into `main`. Written 2026-12-23, updated 2026-12-28.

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

7. **The Records page is faster and finds everything** (`lib/anchor/arweave.ts`, `lib/anchor/reader.ts`). It read only the
   first page of search results and downloaded every record again each time. Now it reads every page, and keeps downloaded
   records in `.burn402/arweave/` (they never change; the folder is not in git). If Arweave cannot be read, the last
   good list is shown with the error and its date. A network picked while the page is still loading stays picked.
8. **The price comparison no longer misses Vast.ai's cheap large GPUs** (`lib/market/prices/fetch.ts`). It asked for one list of
   the cheapest offers, so big GPUs were cut off. It now asks in five fixed memory bands. The size searched for is still
   never sent.
9. **Smaller fixes:** the real market says "on Base" with an Ethereum wallet (it always said Solana). `wallet-test.ts` prints
   PASS only when the payment came from the visitor and the machine was really released. `vitest.config.mts` is new, so
   tests can load the app's routes; the records route now has tests.
10. **A design pass over Rent, Records and Overspend test** (`app/` only, no change to payment or limits). The "meter" look is
    kept. What changed:
    - Approval and the running machine sit above the price table, so the next step is seen first.
    - Form errors appear under the field they are about.
    - On touch screens, buttons and links are at least 44 px tall and fields use 16 px text. The menu has its own row on phones.
    - The price table no longer cuts off its last column, and hides "Exact price" when nothing was quoted.
    - The overspend result is a short headline with the detail below. Repeated sentences and links are gone.
    - Keyboard users get a "Skip to the page" link, and each page has its own browser-tab title.
11. **A display crash no longer takes the buttons with it** (`app/components/Fallback.tsx`, `rescue.ts`). If a table, the machine
    panel or a record fails to draw, only that part is replaced by a short message with "Try again". Cancel and
    Destroy now stay. If the approval box itself fails there is no Pay button, because the amount is not on screen. New:
    an error page and a "There is no page here" page.
12. **`npm run ready`** says in a few seconds what works on this computer and what is missing (wallets, sellers, record services,
    tunnel program, the running app). It only reads.
13. **Records say "Couldn't check" when the identity log is off**, with "Check again". Before, they said in red that the signer
    was not in the log. A record is still never shown as verified without the log.
14. **A purchase record is "Verified" only if three things hold**: the text shown is the text that was signed, the signer is this
    app's broker or ops agent, and it was uploaded by the broker's wallet (`lib/verify/transaction.ts`). Before, a stranger could
    put a real signature beside other text. One malformed record can no longer stop the list or the page.
15. **The Records list can no longer be wiped or silently shortened** (`app/api/records/route.ts`). On 2026-12-27 the testnet
    gateway answered with an empty list, and the app saved it over the good one. Now an empty answer does not replace a list
    that has records. If the search leaves some out, they are kept from the earlier read, checked again through every
    step like the others, marked "From an earlier read", and counted at the top.
16. **`npm run ready` and `npm run public` check the public address itself.** Before, both could report an address that did not
    exist. `npm run public` asks Cloudflare's name server, tries a second address if the first is not published, and says
    "NOT REACHABLE YET" if neither is. The app still starts on this computer.

The app has no AI prompts or model names, so there was nothing to move off Opus 5.5.

## Before and after

| | Before | After |
|---|---|---|
| Tests | 945 passed, 4 skipped | 1013 passed, 4 skipped |
| `npm audit` | 5 | 0 |
| Real seller, free quote for a server | refused (400) | quoted, both providers (and one `cloud-a` GPU) |
| Quoting, real seller, 3 free quotes (one run each) | 14.4 s | 4.7 s |
| Quoting, simulated seller, 1 s per quote | 3.0 s | 1.0 s |
| The same, best region out of stock (5 quotes asked) | 5.0 s | 2.0 s |
| Solana rental on devnet, through the app | not run before the upgrade | passes |
| Mainnet records, first read after a restart (115 records) | 27 s | about 5 s once records are kept |
| Cheapest 48 GB GPU shown by the comparison | $0.590 (RunPod) | $0.244 (Vast.ai) |
| Cheapest 80 GB GPU shown by the comparison | $1.070 (Akash) | $0.339 (Vast.ai) |
| Base rental on Base Sepolia, through the app | stops at payment | stops at payment (no test USDC) |

## Not proven

- **No Base payment has ever settled.** The stand-in wallet `0xf821356Fef7B8E6B852771195c87913aA0fED801` holds no test
  USDC. The owner gets some at https://faucet.circle.com (Base Sepolia), then `npm run wallet:test:base`.
- No real-money purchase and no real MetaMask signature was made in this upgrade.
- "Look for my machine" was checked in the browser with a stand-in wallet and simulated server answers; the server side
  is covered by unit tests.
- No real GPU has been rented with real money in this upgrade. GPU rentals were tested on the test market (simulated machines).
- The live Arweave upload test was not run (it stores a permanent record), and the site was not opened on a real phone.
- The "on Base" wording was not seen in the browser (it needs an Ethereum wallet connected).
- The old records list with an error was seen in the browser with a faked answer, and is covered by route tests.
- The crash fallback for the list of open purchases was not seen in the browser (the same code was, in five other places).
- The new design was not seen for a run that failed, nor for real-money and visitor-wallet runs past the form.

Checked on 2026-12-28: tests, types and lint; the live mainnet records (115 read, 35 verified); the Records page with two real
records hidden from the search answer (both kept, checked again and marked), at desktop and phone width.

Also on 2026-12-27, on the test market: a visitor's rental through the public address (`npm run wallet:test -- 0 visitor`),
an owner's CPU rental and an owner's 16 GB GPU rental (A16) passed, and a GPU above the budget was refused.

Checked on 2026-12-27, in the browser at phone, tablet and desktop widths: a test-market rental (approve, machine ready,
destroy), a refused run, Compare prices, Records, and the overspend test (5 of 5 blocked). No text on the three pages was
under 4.5:1 contrast in the states measured.

Also on 2026-12-27: crashes forced on purpose in the approval box, price table, machine panel, whole market panel, a record
and a whole page (Cancel and Destroy now worked afterwards), and one test-market rental in the production build (approve, pay on
devnet, destroy). `npm start` needs `BURN402_TEST_SELLER=1` for the test market; `npm run public` sets it.

Checked on 2026-12-26: a full test-market rental in the browser with three quotes at a time (approve, pay on devnet, machine
ready, destroy), the overspend test (5 of 5 blocked), and the wallet test, both the full rental and `revoke`.

## Still open

- "Look for my machine" works only while that run is the page's current run. Later the purchase can only be dismissed.
- A run that is found again keeps its first Arweave record.
- "The same machine direct from Vultr" no longer appears for the real seller, because it hides who it resells. The
  comparison with other providers still works.
- The seller's order endpoint sometimes takes up to 60 s.
- **The site cannot be reached from the internet right now.** The address made on 2026-12-27 stopped working within about a day.
  Seven new Cloudflare quick tunnels on 2026-12-28 connected, but Cloudflare never published their addresses. The cause is not
  proven; it looks like Cloudflare's free service. `npm run public` can be tried again later, but a free address does not last.
- **The testnet Arweave gateway (`https://ar-io.dev`) lists none of this app's records** (seen 2026-12-27 and 2026-12-28). Its search
  answers normally but empty, though the records can still be downloaded. So Records on testnet shows 0. The list saved
  before was wiped by the old code. Mainnet records are not affected.
- All 80 payment records on mainnet say "Signer not in this log": they were signed with an older key that this computer's
  log does not have. The other 35 verify.
- The comparison reads the 64 cheapest Vast.ai offers per band, so a need with many vCPUs or a named region can still miss
  a dearer one.
- Not decided: permanent hosting, per-wallet limits, SSH access for visitors, a refund rule.

## Next

1. Choose how to host the site. Cloudflare says free quick tunnels are for testing only.
2. Fund the stand-in wallet and prove the Base payment.
3. Run `npm run test:live` now and then: it is what caught the seller's rename. It needs the ANS servers running.
4. Larger updates left out: @x402/* 2.35, Next 16.5, React 19.3, @solana/kit 8.7, turbo-upload 0.7, TypeScript 7,
   ESLint 10.
5. `LAUNCH.md` is not committed. `config/ans/tl-root-keys.txt` stays uncommitted on purpose.
