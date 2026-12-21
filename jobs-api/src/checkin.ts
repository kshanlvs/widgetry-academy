// Student self check-in rules. Pure functions so they can be tested without a database.
import { randomInt, timingSafeEqual } from "node:crypto";

/** Check-in opens this many minutes before the session starts. */
export const CHECKIN_OPENS_BEFORE_MIN = 15;
/** Check-in closes this many minutes after the session starts. */
export const CHECKIN_CLOSES_AFTER_MIN = 60;
/** Up to this many minutes after the start counts as on time. After that the check-in is late. */
export const ON_TIME_UNTIL_MIN = 15;

export function checkinWindow(startsAt: Date, now: Date) {
  const opensAt = startsAt.getTime() - CHECKIN_OPENS_BEFORE_MIN * 60_000;
  const closesAt = startsAt.getTime() + CHECKIN_CLOSES_AFTER_MIN * 60_000;
  const t = now.getTime();
  return { opensAt: new Date(opensAt), closesAt: new Date(closesAt), open: t >= opensAt && t <= closesAt };
}

/** present if checked in on time, late if after the on-time cut-off. */
export function checkinStatus(startsAt: Date, now: Date): "present" | "late" {
  return now.getTime() <= startsAt.getTime() + ON_TIME_UNTIL_MIN * 60_000 ? "present" : "late";
}

/** A fresh six-digit code. */
export function newCheckinCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Constant-time comparison of a typed code with the stored one. */
export function codesMatch(typed: string, stored: string): boolean {
  const a = Buffer.from(String(typed).trim());
  const b = Buffer.from(String(stored));
  return a.length === b.length && timingSafeEqual(a, b);
}
