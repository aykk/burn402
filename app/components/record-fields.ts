/** Fields of a stored record, which anyone can write: a value of the wrong type becomes null instead of an error. */

/** The furthest second a JavaScript date can hold. */
const LAST_SECOND = 8.64e12;

export const textOrNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export const secondsOrNull = (v: unknown): number | null => (typeof v === "number" && Math.abs(v) <= LAST_SECOND ? Math.floor(v) : null);

/** "2026-12-27 18:00:00 UTC", or null when there is no usable date. */
export function when(seconds: unknown): string | null {
  const s = secondsOrNull(seconds);
  if (s === null) return null;
  const at = new Date(s * 1000).toISOString();
  const [day, time] = at.split("T");
  return `${day} ${time.slice(0, 8)} UTC`;
}
