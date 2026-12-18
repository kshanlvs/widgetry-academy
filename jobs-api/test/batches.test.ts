import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSessions, istToUtc, isValidDate, daysBetween, istDay } from "../src/batchTime.ts";

test("sessions land on the chosen weekdays at the India time", () => {
  // Sat 19 Dec 2026 is a Saturday. 17:30 IST is 12:00 UTC.
  const s = generateSessions("2026-12-19", "17:30", ["sat", "sun"], 4).map(d => d.toISOString());
  assert.deepEqual(s, [
    "2026-12-19T12:00:00.000Z",
    "2026-12-20T12:00:00.000Z",
    "2026-12-26T12:00:00.000Z",
    "2026-12-27T12:00:00.000Z",
  ]);
});

test("start date that is not a chosen weekday moves to the next one", () => {
  // Thu 17 Dec 2026, teaching only Saturdays
  const s = generateSessions("2026-12-17", "10:00", ["sat"], 2).map(istDay);
  assert.deepEqual(s, ["2026-12-19", "2026-12-26"]);
});

test("date and time checks", () => {
  assert.equal(isValidDate("2026-02-29"), false);
  assert.equal(isValidDate("2026-12-19"), true);
  assert.equal(istToUtc("2026-12-19", "00:30").toISOString(), "2026-12-18T19:00:00.000Z");
});

test("days counted in India calendar days", () => {
  const now = new Date("2026-12-17T20:00:00Z"); // 17 Dec, 1:30 am IST on the 18th
  assert.equal(daysBetween(new Date("2026-12-26T12:00:00Z"), now), 8);
  assert.equal(daysBetween(new Date("2026-12-18T10:00:00Z"), now), 0);
});
