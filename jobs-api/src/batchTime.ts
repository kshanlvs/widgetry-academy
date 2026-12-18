// Schedule rules for batches. Times are entered in India time (IST, UTC+05:30, no daylight saving),
// stored in UTC, and turned into calendar days in IST for display and day counts.

export const IST_OFFSET_MIN = 330;
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const DAY_INDEX: Record<string, number> = Object.fromEntries(DAY_KEYS.map((k, i) => [k, i]));

export const isValidDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
};

/** The UTC instant of a given India wall-clock time. */
export function istToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, hh!, mm!) - IST_OFFSET_MIN * 60_000);
}

/** The first `total` sessions on the chosen weekdays, starting on or after startDate. */
export function generateSessions(startDate: string, startTime: string, days: readonly string[], total: number): Date[] {
  const [y, m, d] = startDate.split("-").map(Number);
  const [hh, mm] = startTime.split(":").map(Number);
  const wanted = new Set(days.map(k => DAY_INDEX[k]!));
  const out: Date[] = [];
  let cursor = Date.UTC(y!, m! - 1, d!);
  for (let guard = 0; out.length < total && guard < 366 * 5; guard++, cursor += 86_400_000) {
    const day = new Date(cursor);
    if (!wanted.has(day.getUTCDay())) continue;
    out.push(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hh!, mm!) - IST_OFFSET_MIN * 60_000));
  }
  return out;
}

/** The India calendar date (YYYY-MM-DD) of an instant. */
export const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 10);

/** Whole calendar days from `from` to `to` in India time (negative if `to` is earlier). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.parse(istDay(from) + "T00:00:00Z");
  const b = Date.parse(istDay(to) + "T00:00:00Z");
  return Math.round((a - b) / 86_400_000);
}
