// Rules for paid students, batch assignment, capacity and the daily batch limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { assignmentProblem, dayLimitProblem } from "../src/enrollments.js";

const base = {
  enrollment: { course: "flutter-10-days", status: "paid", batch_id: null as number | null },
  batch: { course: "flutter-10-days", status: "active" },
  targetBatchId: 5,
  memberCount: 3,
  capacity: 10,
};

test("assignment: a paid student can join a batch of their course", () => {
  assert.equal(assignmentProblem(base), null);
});

test("assignment: refunded payments can't be assigned", () => {
  assert.match(assignmentProblem({ ...base, enrollment: { ...base.enrollment, status: "refunded" } })!, /refunded/);
});

test("assignment: a cancelled batch is refused", () => {
  assert.match(assignmentProblem({ ...base, batch: { ...base.batch, status: "cancelled" } })!, /cancelled/);
});

test("assignment: a student paid for another course is refused", () => {
  assert.match(assignmentProblem({ ...base, batch: { ...base.batch, course: "bloc-crash-course" } })!, /different course/);
});

test("assignment: a student already in another batch of the same course is refused", () => {
  assert.match(assignmentProblem({ ...base, enrollment: { ...base.enrollment, batch_id: 9 } })!, /another batch/);
});

test("assignment: re-assigning to the same batch is allowed (no-op)", () => {
  assert.equal(assignmentProblem({ ...base, enrollment: { ...base.enrollment, batch_id: 5 }, memberCount: 10 }), null);
});

test("capacity: the 11th student is blocked, the 10th is allowed", () => {
  assert.equal(assignmentProblem({ ...base, memberCount: 9 }), null);
  assert.match(assignmentProblem({ ...base, memberCount: 10 })!, /full \(10 students\)/);
});

test("capacity: the limit comes from settings, not a hard-coded 10", () => {
  assert.match(assignmentProblem({ ...base, memberCount: 6, capacity: 6 })!, /full \(6 students\)/);
});

test("daily limit: allowed while fewer than the limit start that day", () => {
  assert.equal(dayLimitProblem(0, 2, "2026-12-21"), null);
  assert.equal(dayLimitProblem(1, 2, "2026-12-21"), null);
});

test("daily limit: blocked once the limit is reached", () => {
  assert.match(dayLimitProblem(2, 2, "2026-12-21")!, /2 batches already start on 2026-12-21/);
  assert.match(dayLimitProblem(3, 2, "2026-12-21")!, /3 batches already start/);
});

test("daily limit: wording is right for one batch", () => {
  assert.match(dayLimitProblem(1, 1, "2026-12-21")!, /1 batch already starts/);
});
