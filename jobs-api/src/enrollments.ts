// Paid students, their batch assignment, and the batch limits. The rules are pure functions so they can be tested.
import { query, exec, tx } from "./db.js";
import { HttpError } from "./errors.js";

export const DEFAULT_CAPACITY = 10;
export const DEFAULT_BATCHES_PER_DAY = 2;

/** Short-course slugs that map to a batch course key. Anything else is not a batch course. */
export const WORKSHOP_TO_COURSE: Record<string, string> = {
  "bloc-crash-course": "bloc-crash-course",
  "flutter-clean-architecture-course": "flutter-clean-architecture",
};

// ---------- Pure rules ----------

export interface AssignInput {
  enrollment: { course: string; status: string; batch_id: number | null };
  batch: { course: string; status: string };
  targetBatchId: number;
  memberCount: number;
  capacity: number;
}

/** Returns the reason an assignment is refused, or null when it is allowed. */
export function assignmentProblem(i: AssignInput): string | null {
  if (i.enrollment.status === "refunded") return "This payment was refunded, so the student can't be assigned.";
  if (i.batch.status === "cancelled") return "This batch is cancelled.";
  if (i.batch.course !== i.enrollment.course) return "This student paid for a different course than this batch teaches.";
  if (i.enrollment.batch_id === i.targetBatchId) return null; // already there
  if (i.enrollment.batch_id) return "This student is already in another batch for this course. Unassign them there first.";
  if (i.memberCount >= i.capacity) return `This batch is full (${i.capacity} students).`;
  return null;
}

/** Returns the reason a new batch can't start on this day, or null. count = batches already starting that day. */
export function dayLimitProblem(count: number, perDay: number, date: string): string | null {
  if (count < perDay) return null;
  return `${count} batch${count === 1 ? " already starts" : "es already start"} on ${date}. The limit is ${perDay} a day. Change the limit in batch settings or pick another date.`;
}

// ---------- Settings ----------

export async function getBatchSettings(): Promise<{ capacity: number; batchesPerDay: number }> {
  const rows = await query<{ k: string; v: string }>("SELECT k, v FROM batch_settings WHERE k IN ('batch_capacity', 'batches_per_day')");
  const map = new Map(rows.map(r => [r.k, Number(r.v)]));
  return {
    capacity: map.get("batch_capacity") || DEFAULT_CAPACITY,
    batchesPerDay: map.get("batches_per_day") || DEFAULT_BATCHES_PER_DAY,
  };
}

export async function saveBatchSettings(capacity: number, batchesPerDay: number) {
  await tx(async c => {
    await c.execute("INSERT INTO batch_settings (k, v) VALUES ('batch_capacity', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [String(capacity)]);
    await c.execute("INSERT INTO batch_settings (k, v) VALUES ('batches_per_day', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [String(batchesPerDay)]);
  });
  return getBatchSettings();
}

// ---------- Sync from payments ----------

/**
 * Makes course_enrollments match what has been paid. Safe to run any time: it only adds or updates rows,
 * and never removes a batch assignment. Returns how many rows were written.
 */
export async function syncPaidEnrollments(
  flagshipRegistration: (uid: string) => Promise<{ name?: string; email?: string; phone?: string; payStatus?: string; amountPaid?: number; plan?: string | null } | null>,
  flagshipCourse: string,
): Promise<{ written: number; skipped: number }> {
  let written = 0;
  let skipped = 0;

  // Flagship course: students with a paid order in the payments table, details from the registration store
  const flagshipUids = await query<{ uid: string }>("SELECT DISTINCT uid FROM payments WHERE status = 'paid'");
  for (const { uid } of flagshipUids) {
    const reg = await flagshipRegistration(uid);
    const s = (reg?.payStatus ?? "").toLowerCase();
    if (!reg || (s !== "paid" && s !== "part-paid")) { skipped++; continue; }
    await upsertEnrollment({ uid, course: flagshipCourse, name: reg.name, email: reg.email, phone: reg.phone, status: s as "paid" | "part-paid", amountPaid: Number(reg.amountPaid ?? 0) });
    written++;
  }

  // Short courses that are batch courses: confirmed workshop enrolments
  const workshops = await query<{ uid: string; name: string | null; email: string | null; phone: string | null; amount: number; slug: string; status: string }>(
    `SELECT e.uid, e.name, e.email, e.phone, e.amount, w.slug, e.status
       FROM workshop_enrollments e JOIN workshops w ON w.id = e.workshop_id
      WHERE e.paid_at IS NOT NULL AND e.status IN ('confirmed', 'refunded')`);
  for (const w of workshops) {
    const course = WORKSHOP_TO_COURSE[w.slug];
    if (!course) { skipped++; continue; }
    await upsertEnrollment({
      uid: w.uid, course, name: w.name ?? undefined, email: w.email ?? undefined, phone: w.phone ?? undefined,
      status: w.status === "refunded" ? "refunded" : "paid", amountPaid: Math.round(Number(w.amount) / 100),
    });
    written++;
  }
  return { written, skipped };
}

async function upsertEnrollment(e: { uid: string; course: string; name?: string; email?: string; phone?: string; status: "paid" | "part-paid" | "refunded"; amountPaid: number }) {
  await exec(
    `INSERT INTO course_enrollments (uid, course, name, email, phone, status, amount_paid, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'sync')
     ON DUPLICATE KEY UPDATE name = VALUES(name), email = VALUES(email), phone = VALUES(phone),
       status = VALUES(status), amount_paid = VALUES(amount_paid), synced_at = CURRENT_TIMESTAMP`,
    [e.uid, e.course, e.name?.trim() || null, e.email?.trim().toLowerCase() || null, e.phone?.trim() || null, e.status, e.amountPaid]);
}

// ---------- Assignment ----------

/** Reads the first row of a query inside a transaction. */
async function one<T = any>(c: any, sql: string, params: unknown[] = []): Promise<T | undefined> {
  const [rows] = await c.query(sql, params);
  return (rows as T[])[0];
}

/** Assigns a paid student to a batch. Capacity is checked inside a transaction, so two admins can't overfill a batch. */
export async function assignEnrollment(enrollmentId: number, batchId: number, capacity: number) {
  return tx(async c => {
    const e = await one<any>(c, "SELECT id, uid, course, status, batch_id, name, email, phone FROM course_enrollments WHERE id = ? FOR UPDATE", [enrollmentId]);
    if (!e) throw new HttpError(404, "Student not found.");
    const b = await one<any>(c, "SELECT id, course, status FROM batches WHERE id = ? FOR UPDATE", [batchId]);
    if (!b) throw new HttpError(404, "Batch not found.");
    const cnt = await one<any>(c, "SELECT COUNT(*) AS n FROM batch_members WHERE batch_id = ?", [batchId]);
    const problem = assignmentProblem({ enrollment: e, batch: b, targetBatchId: batchId, memberCount: Number(cnt?.n ?? 0), capacity });
    if (problem) throw new HttpError(409, problem);
    if (e.batch_id === batchId) return { ok: true, already: true };

    if (!e.email) throw new HttpError(400, "This student has no email, so they can't be added to a batch. Add their email first.");
    // Reuse the batch row with the same email if there is one, so nobody is listed twice
    const existing = await one<any>(c, "SELECT id FROM batch_members WHERE batch_id = ? AND email = ?", [batchId, e.email]);
    if (existing) {
      await c.execute("UPDATE batch_members SET uid = COALESCE(uid, ?) WHERE id = ?", [e.uid, existing.id]);
    } else {
      await c.execute("INSERT INTO batch_members (batch_id, email, name, phone, uid) VALUES (?, ?, ?, ?, ?)", [batchId, e.email, e.name ?? e.email, e.phone ?? null, e.uid]);
    }
    await c.execute("UPDATE course_enrollments SET batch_id = ? WHERE id = ?", [batchId, enrollmentId]);
    return { ok: true, already: false };
  });
}

/** Removes a student from their batch for this course. Refused when attendance is already recorded, so history isn't lost. */
export async function unassignEnrollment(enrollmentId: number) {
  return tx(async c => {
    const e = await one<any>(c, "SELECT id, email, batch_id FROM course_enrollments WHERE id = ? FOR UPDATE", [enrollmentId]);
    if (!e) throw new HttpError(404, "Student not found.");
    if (!e.batch_id) return { ok: true };
    const m = await one<any>(c, "SELECT id FROM batch_members WHERE batch_id = ? AND email = ?", [e.batch_id, e.email ?? ""]);
    if (m) {
      const att = await one<any>(c, "SELECT COUNT(*) AS n FROM batch_attendance WHERE member_id = ?", [m.id]);
      if (Number(att?.n ?? 0) > 0) throw new HttpError(409, "Attendance is already recorded for this student in this batch, so they can't be removed here. Remove them from the batch page instead.");
      await c.execute("DELETE FROM batch_members WHERE id = ?", [m.id]);
    }
    await c.execute("UPDATE course_enrollments SET batch_id = NULL WHERE id = ?", [enrollmentId]);
    return { ok: true };
  });
}
