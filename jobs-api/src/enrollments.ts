// Paid students, their batch assignment, and the batch limits. The rules are pure functions so they can be tested.
import { query, exec, tx } from "./db.js";
import { HttpError } from "./errors.js";
import { batchKeyForSlug, courseByKey } from "./courses.js";
import { canSendMail, sendMail } from "./mailer.js";
import { notifyUser } from "./notify.js";

export const DEFAULT_CAPACITY = 10;
export const DEFAULT_BATCHES_PER_DAY = 2;

/** Where "a paid student is waiting for a batch" alerts go. */
const adminAlertEmail = () => process.env.ADMIN_NOTIFY_EMAIL || "kishantechdev@gmail.com";
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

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
    const course = await batchKeyForSlug(w.slug);
    if (!course) { skipped++; continue; }
    await upsertEnrollment({
      uid: w.uid, course, name: w.name ?? undefined, email: w.email ?? undefined, phone: w.phone ?? undefined,
      status: w.status === "refunded" ? "refunded" : "paid", amountPaid: Math.round(Number(w.amount) / 100),
    });
    written++;
  }
  return { written, skipped };
}

export interface PaidStudent { uid: string; course: string; name?: string; email?: string; phone?: string; status: "paid" | "part-paid" | "refunded"; amountPaid: number }

/**
 * Called the moment a payment is confirmed: records the student for the course and, when the course allows it
 * and a batch has room, places them in it. Never throws: a payment must not fail because placement did.
 */
export async function enrolPaidStudent(e: PaidStudent): Promise<{ placed: boolean; batchId?: number; waiting?: string }> {
  try {
    const course = await courseByKey(e.course);
    if (!course?.runsBatches) return { placed: false };
    await upsertEnrollment(e);
    if (e.status !== "paid") return { placed: false, waiting: "part payment" };
    return await autoPlace(e.uid, e.course);
  } catch (err: any) {
    console.warn(`[enrol] ${e.uid} / ${e.course} failed: ${err?.message}`);
    return { placed: false, waiting: "error" };
  }
}

/** A refund marks the student refunded for that course. Their batch, attendance and any certificate are left as they are. */
export async function markEnrollmentRefunded(uid: string, courseKey: string) {
  await exec("UPDATE course_enrollments SET status = 'refunded' WHERE uid = ? AND course = ?", [uid, courseKey]);
}

/**
 * Places a fully paid student who has no batch yet into the earliest batch of their course that has not started
 * and has room. Otherwise they stay on the waiting list and the admin is told. Never moves a student who already has a batch.
 */
export async function autoPlace(uid: string, courseKey: string): Promise<{ placed: boolean; batchId?: number; waiting?: string }> {
  const course = await courseByKey(courseKey);
  if (!course?.runsBatches) return { placed: false };
  const [en] = await query<any>("SELECT id, status, batch_id, email, name FROM course_enrollments WHERE uid = ? AND course = ?", [uid, courseKey]);
  if (!en || en.status !== "paid" || en.batch_id) return { placed: false };
  if (!course.autoAssign) return { placed: false, waiting: "automatic placement is off for this course" };
  if (!en.email) { await alertWaiting(en, course.shortTitle, "they have no email on file"); return { placed: false, waiting: "no email" }; }
  const placed = await placeInOpenBatch(en.id, uid, courseKey);
  if (placed) return placed;
  await alertWaiting(en, course.shortTitle, "no upcoming batch has room");
  return { placed: false, waiting: "no batch with room" };
}

async function placeInOpenBatch(enrollmentId: number, uid: string, courseKey: string) {
  const { capacity } = await getBatchSettings();
  const open = await query<{ id: number; title: string; start_date: any }>(
    "SELECT id, title, start_date FROM batches WHERE course = ? AND status = 'active' AND start_date >= ? ORDER BY start_date, id", [courseKey, todayIst()]);
  for (const b of open) {
    try {
      const r = await assignEnrollment(enrollmentId, b.id, capacity);
      if (!r.already) void notifyUser(uid, { title: "Your batch is ready", body: `${b.title}. Check the schedule and class link in My courses.`, data: { type: "batch", batchId: String(b.id) } });
      return { placed: true as const, batchId: b.id };
    } catch (err: any) {
      if (!(err instanceof HttpError && err.status === 409)) throw err;   // full or not allowed: try the next batch
    }
  }
  return null;
}

/** After a batch is created: places waiting paid students of that course, oldest payment first, until the batch is full. */
export async function fillWaitingList(batchId: number): Promise<number> {
  const [b] = await query<any>("SELECT id, course, status, start_date FROM batches WHERE id = ?", [batchId]);
  if (!b || b.status !== "active") return 0;
  const course = await courseByKey(b.course);
  if (!course?.runsBatches || !course.autoAssign) return 0;
  const { capacity } = await getBatchSettings();
  const waiting = await query<{ id: number; uid: string }>(
    "SELECT id, uid FROM course_enrollments WHERE course = ? AND batch_id IS NULL AND status = 'paid' AND email IS NOT NULL ORDER BY created_at, id", [b.course]);
  let placed = 0;
  for (const w of waiting) {
    try {
      const r = await assignEnrollment(w.id, batchId, capacity);
      if (!r.already) { placed++; void notifyUser(w.uid, { title: "Your batch is ready", body: "You've been placed in a batch. Check the schedule and class link in My courses.", data: { type: "batch", batchId: String(batchId) } }); }
    } catch (err: any) {
      if (err instanceof HttpError && err.status === 409) { if (/full/i.test(err.message)) break; continue; }
      throw err;
    }
  }
  return placed;
}

async function alertWaiting(en: { name?: string | null; email?: string | null }, course: string, why: string) {
  if (!canSendMail()) { console.warn(`[enrol] ${en.name ?? en.email ?? "a student"} is waiting for a ${course} batch (${why})`); return; }
  try {
    await sendMail({
      to: adminAlertEmail(),
      subject: `A paid student is waiting for a batch: ${course}`,
      text: [`${en.name || en.email || "A student"} has paid for ${course} and is waiting for a batch (${why}).`, "",
        "Create a batch for this course in Admin → Batches. They will be placed in it automatically, in the order they paid."].join("\n"),
    });
  } catch (err: any) { console.warn(`[enrol] alert email failed: ${err?.message}`); }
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
