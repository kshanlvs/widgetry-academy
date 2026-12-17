import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIstLocal, buildInvite } from "../src/demoInvite.ts";

test("parses India-time demo slots as the right instant", () => {
  const d = parseIstLocal("2026-12-18T17:30");
  assert.ok(d);
  assert.equal(d!.toISOString(), "2026-12-18T12:00:00.000Z");
});

test("rejects malformed times", () => {
  assert.equal(parseIstLocal("18/12/2026 5:30"), null);
  assert.equal(parseIstLocal("2026-13-40T99:99"), null);
});

test("invite includes the time, link and a calendar file in UTC", () => {
  const inv = buildInvite({
    name: "Stuti Singhal", course: "flutter-10-days",
    when: parseIstLocal("2026-12-18T17:30")!, link: "https://meet.google.com/abc-defg-hij", uid: 7,
  });
  assert.match(inv.text, /Hi Stuti,/);
  assert.match(inv.text, /https:\/\/meet\.google\.com\/abc-defg-hij/);
  assert.match(inv.subject, /Flutter in 10 Days/);
  assert.match(inv.ics, /DTSTART:20261218T120000Z/);
  assert.match(inv.ics, /UID:demo-7@widgetryacademy\.in/);
});
