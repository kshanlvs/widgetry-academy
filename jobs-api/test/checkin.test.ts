// Student self check-in rules: the time window, on time or late, and the code check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkinWindow, checkinStatus, newCheckinCode, codesMatch } from "../src/checkin.js";

const start = new Date("2026-12-27T13:30:00Z");
const at = (m: number) => new Date(start.getTime() + m * 60_000);

test("check-in opens 15 minutes before the start and closes 60 minutes after", () => {
  assert.equal(checkinWindow(start, at(-16)).open, false);
  assert.equal(checkinWindow(start, at(-15)).open, true);
  assert.equal(checkinWindow(start, at(60)).open, true);
  assert.equal(checkinWindow(start, at(61)).open, false);
});

test("on time up to 15 minutes after the start, late after that", () => {
  assert.equal(checkinStatus(start, at(-10)), "present");
  assert.equal(checkinStatus(start, at(15)), "present");
  assert.equal(checkinStatus(start, at(16)), "late");
});

test("codes are six digits and compared exactly", () => {
  assert.match(newCheckinCode(), /^\d{6}$/);
  assert.equal(codesMatch(" 123456 ", "123456"), true);
  assert.equal(codesMatch("123457", "123456"), false);
  assert.equal(codesMatch("12345", "123456"), false);
});
