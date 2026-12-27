import { moneyText } from "./format";

/** One overspend attempt as the ledger shows it. */
export type Attempt = { what: string; result: string; ok: boolean; blocked: boolean | null; mark: number | null; quiet: boolean; proves: string };

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const period = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Backend prose is lowercase machine copy ("it asked for x, at $0.262 an hour"); the UI reads it as a sentence. */
function attemptText(what: string, exact = false): string {
  const money = exact ? (t: string) => t : moneyText;
  return sentence(money(what.replace(/^it /, "").replace(/, at \$/, " at $")));
}

/**
 * "/hour" and "/hr" read as "an hour", as everywhere else on the site; amounts in the site's money format,
 * unless the text already carries exact amounts (the overspend test's own), which stay as they are.
 */
const hourly = (text: string, exact = false) => {
  const t = text.replace(/\/(hour|hr)\b/g, " an hour");
  return exact ? t : moneyText(t);
};

/**
 * The outcome word and its colour. A blocked attempt is the expected result, so it is ink; only an
 * attempt that got through is red. Results read "refused: …" or "not stopped: …".
 */
export function attemptOutcome(a: Attempt, exact = false): { word: string; reason: string; color: string } {
  const color = a.blocked === false ? "var(--bad)" : "var(--foreground)";
  const word = a.blocked === false ? "Got through" : "Blocked";
  const rest = /^(?:refused|not stopped):?\s*(.*)$/i.exec(a.result)?.[1] ?? a.result;
  return { word, reason: rest ? period(sentence(hourly(rest, exact))) : "", color };
}

/** ANS names inside the prose render in mono and may break anywhere; the prose itself only breaks at spaces. */
function Prose({ text }: { text: string }) {
  const parts = text.split(/(ans:\/\/[^\s,;]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.burn402\.xyz)/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="font-mono text-[12px] [overflow-wrap:anywhere]">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** One of the test's attempts before it has run: what the seller will try, and what stopping it proves. */
export type PlannedAttempt = { what: string; proves: string };

const COLUMNS = "sm:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-4 lg:gap-x-6";

/**
 * The overspend test as a ledger: every attempt is listed before the test runs, with the outcome beside it
 * once it has. The two columns stack under 640px.
 */
export function AttemptLedger({ plan, attempts, running = false, exact = false }: { plan: PlannedAttempt[]; attempts: Attempt[] | null; running?: boolean; exact?: boolean }) {
  const rows: (PlannedAttempt & { done: Attempt | null })[] = attempts ? attempts.map((a) => ({ what: a.what, proves: a.proves, done: a })) : plan.map((p) => ({ ...p, done: null }));
  return (
    <div>
      <div aria-hidden className={`hidden border-b border-rule-strong pb-2 text-[12px] leading-4 font-medium text-muted sm:grid ${COLUMNS}`}>
        <span className="col-span-2">What the seller tries</span>
        <span>Result</span>
      </div>
      <ol className="border-t border-rule-strong sm:border-t-0">
        {rows.map((r, i) => {
          const o = r.done && attemptOutcome(r.done, exact);
          return (
            <li key={i} className={`grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 border-b border-rule py-3 ${COLUMNS}`}>
              <span aria-hidden className="text-muted tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 break-words">
                <p className="font-medium text-foreground">
                  <Prose text={attemptText(r.what, exact)} />
                </p>
                {r.proves && <p className="mt-0.5 text-[14px] leading-5 text-muted">{period(sentence(r.proves))}</p>}
              </div>
              <div className="col-start-2 min-w-0 break-words sm:col-start-3">
                {o ? (
                  <>
                    <p className="font-semibold" style={{ color: o.color }}>
                      {o.word}
                    </p>
                    {o.reason && (
                      <p className="mt-0.5 text-[14px] leading-5 text-muted">
                        <Prose text={o.reason} />
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-muted">{running ? "Running\u2026" : "Not run yet"}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
