// Batch tracking: students see their own progress, mentors record attendance for their batches,
// and admins set up batches, mentors and students. Every route checks who is asking.
import { Router, type Request } from "express";
import { z } from "zod";
import { query, exec, tx } from "../db.js";
import { wrap, HttpError } from "../errors.js";
import { requireAuth } from "../auth.js";
import { DEMO_COURSES } from "./demos.js";
import { DAY_KEYS, generateSessions, isValidDate, istToUtc, istDay, daysBetween } from "../batchTime.js";

type Row = Record<string, any>;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const lower = (v: string) => v.trim().toLowerCase();

const EMAIL = z.string().trim().max(190).transform(lower).pipe(z.string().email("Enter a valid email"));
const PHONE = z.string().trim().max(20).transform(v => v.replace(/[^\d+]/g, "")).optional().transform(v => v || null);
const ID = z.coerce.number().int().positive();

// ---------- Who is asking ----------

/** The teaching mentor row for the signed-in user, linking by verified email on first sign-in. */
async function mentorFor(req: Request): Promise<{ id: number; name: string } | null> {
  const u = req.user!;
  const [byUid] = await query<Row>("SELECT id, name, active FROM teaching_mentors WHERE uid = ?", [u.uid]);
  if (byUid) return byUid.active ? { id: byUid.id, name: byUid.name } : null;
  if (!u.email || !u.emailVerified) return null;
  const [m] = await query<Row>("SELECT id, name, active, uid FROM teaching_mentors WHERE email = ?", [lower(u.email)]);
  if (!m || !m.active || (m.uid && m.uid !== u.uid)) return null;
  if (!m.uid) await exec("UPDATE teaching_mentors SET uid = ? WHERE id = ? AND uid IS NULL", [u.uid, m.id]);
  return { id: m.id, name: m.name };
}

/** Links student rows to this account when the verified email matches, then returns nothing; callers query by uid. */
async function linkStudent(req: Request) {
  const u = req.user!;
  if (u.email && u.emailVerified) {
    await exec("UPDATE batch_members SET uid = ? WHERE email = ? AND uid IS NULL", [u.uid, lower(u.email)]);
  }
}

// ---------- Progress, computed from the sessions ----------

interface Session { id: number; batch_id: number; session_no: number; starts_at: Date; status: "scheduled" | "held" | "cancelled" }

function progressOf(sessions: Session[], now: Date) {
  const live = sessions.filter(s => s.status !== "cancelled");
  const held = sessions.filter(s => s.status === "held").length;
  const notRecorded = sessions.filter(s => s.status === "scheduled" && s.starts_at <= now).length;
  const next = sessions.find(s => s.status === "scheduled" && s.starts_at > now) ?? null;
  const last = live[live.length - 1] ?? null;
  return {
    total: sessions.length,
    held,
    cancelled: sessions.filter(s => s.status === "cancelled").length,
    notRecorded,
    nextSession: next ? { no: next.session_no, startsAt: iso(next.starts_at), daysAway: daysBetween(next.starts_at, now) } : null,
    lastSessionAt: last ? iso(last.starts_at) : null,
    daysLeft: last ? Math.max(0, daysBetween(last.starts_at, now)) : null,
    finished: !next && !!last && last.starts_at <= now,
  };
}

function sessionState(s: Session, now: Date) {
  if (s.status === "held") return "held";
  if (s.status === "cancelled") return "cancelled";
  return s.starts_at > now ? "upcoming" : "not_recorded";
}

async function sessionsByBatch(batchIds: number[]): Promise<Map<number, Session[]>> {
  const map = new Map<number, Session[]>();
  if (!batchIds.length) return map;
  const rows = await query<Session>(
    `SELECT id, batch_id, session_no, starts_at, status FROM batch_sessions WHERE batch_id IN (${batchIds.map(() => "?").join(",")}) ORDER BY batch_id, session_no`,
    batchIds);
  for (const r of rows) {
    const arr = map.get(r.batch_id) ?? [];
    arr.push({ ...r, starts_at: new Date(r.starts_at) });
    map.set(r.batch_id, arr);
  }
  return map;
}

async function mentorNames(ids: number[]): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  if (!ids.length) return map;
  const rows = await query<Row>(`SELECT id, name FROM teaching_mentors WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
  for (const r of rows) map.set(r.id, r.name);
  return map;
}

// ---------- Student: /me/batches ----------

export const batchesRouter = Router();
batchesRouter.use(["/me/batches", "/teaching"], (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

batchesRouter.get("/me/batches", requireAuth, wrap(async (req, res) => {
  await linkStudent(req);
  const mine = await query<Row>(
    `SELECT m.id AS member_id, b.id, b.title, b.course, b.status, b.mentor_id, b.total_sessions, b.start_time, b.days, b.duration_min
       FROM batch_members m JOIN batches b ON b.id = m.batch_id
      WHERE m.uid = ? ORDER BY b.start_date DESC LIMIT 20`, [req.user!.uid]);
  const now = new Date();
  const sessions = await sessionsByBatch(mine.map(b => b.id));
  const names = await mentorNames(mine.map(b => b.mentor_id).filter(Boolean));
  const att = mine.length ? await query<Row>(
    `SELECT a.session_id, a.status FROM batch_attendance a
       JOIN batch_sessions s ON s.id = a.session_id
      WHERE a.member_id IN (${mine.map(() => "?").join(",")})`, mine.map(b => b.member_id)) : [];
  const attendanceBySession = new Map(att.map(a => [a.session_id, a.status as string]));

  res.json({
    batches: mine.map(b => {
      const list = sessions.get(b.id) ?? [];
      const mySessions = list.map(s => ({
        no: s.session_no,
        startsAt: iso(s.starts_at),
        state: sessionState(s, now),
        myAttendance: attendanceBySession.get(s.id) ?? null,
      }));
      const recorded = mySessions.filter(s => s.myAttendance);
      const attended = recorded.filter(s => s.myAttendance !== "absent").length;
      return {
        id: b.id,
        title: b.title,
        course: b.course,
        status: b.status,
        mentorName: b.mentor_id ? names.get(b.mentor_id) ?? null : null,
        progress: progressOf(list, now),
        attendance: { attended, missed: recorded.length - attended },
        sessions: mySessions,
      };
    }),
  });
}));

// ---------- Mentor: /teaching/batches ----------

/** Loads a batch and checks the mentor is assigned to it. Admins use the admin routes. */
async function assignedBatch(mentorId: number, batchId: number) {
  const [b] = await query<Row>("SELECT * FROM batches WHERE id = ? AND mentor_id = ?", [batchId, mentorId]);
  if (!b) throw new HttpError(404, "Batch not found.");
  return b;
}

async function batchDetail(batch: Row, opts: { withContact: boolean }) {
  const now = new Date();
  const list = (await sessionsByBatch([batch.id])).get(batch.id) ?? [];
  const members = await query<Row>("SELECT id, name, email, phone, uid FROM batch_members WHERE batch_id = ? ORDER BY name", [batch.id]);
  const att = list.length ? await query<Row>(
    `SELECT a.session_id, a.member_id, a.status, a.marked_at FROM batch_attendance a
       WHERE a.session_id IN (${list.map(() => "?").join(",")})`, list.map(s => s.id)) : [];
  const attBy = new Map<string, { status: string; markedAt: string | null }>();
  for (const a of att) attBy.set(`${a.session_id}:${a.member_id}`, { status: a.status, markedAt: iso(a.marked_at) });
  return {
    id: batch.id,
    title: batch.title,
    course: batch.course,
    status: batch.status,
    startTime: batch.start_time,
    days: String(batch.days).split(","),
    durationMin: batch.duration_min,
    progress: progressOf(list, now),
    sessions: list.map(s => ({
      id: s.id,
      no: s.session_no,
      startsAt: iso(s.starts_at),
      status: s.status,
      state: sessionState(s, now),
      attendance: members.map(m => ({ memberId: m.id, ...(attBy.get(`${s.id}:${m.id}`) ?? { status: null, markedAt: null }) })),
    })),
    members: members.map(m => ({
      id: m.id,
      name: m.name,
      ...(opts.withContact ? { email: m.email, phone: m.phone, signedIn: !!m.uid } : {}),
    })),
  };
}

batchesRouter.get("/teaching/batches", requireAuth, wrap(async (req, res) => {
  const me = await mentorFor(req);
  if (!me) throw new HttpError(403, "Only assigned mentors can open this page.");
  const rows = await query<Row>("SELECT * FROM batches WHERE mentor_id = ? ORDER BY start_date DESC LIMIT 50", [me.id]);
  const sessions = await sessionsByBatch(rows.map(r => r.id));
  const now = new Date();
  res.json({
    mentor: { name: me.name },
    batches: rows.map(b => ({
      id: b.id, title: b.title, course: b.course, status: b.status,
      progress: progressOf(sessions.get(b.id) ?? [], now),
    })),
  });
}));

batchesRouter.get("/teaching/batches/:id", requireAuth, wrap(async (req, res) => {
  const me = await mentorFor(req);
  if (!me) throw new HttpError(403, "Only assigned mentors can open this page.");
  const batch = await assignedBatch(me.id, ID.parse(req.params.id));
  res.json(await batchDetail(batch, { withContact: false }));
}));

const attendanceBody = z.object({
  status: z.enum(["held", "cancelled"]),
  records: z.array(z.object({
    memberId: ID,
    status: z.enum(["present", "absent", "late"]),
  })).max(200).default([]),
});

/** Records a session's attendance. Used by the mentor and the admin; the caller has already checked access. */
async function recordAttendance(batchId: number, sessionId: number, markedBy: string, rawBody: unknown) {
  const body = attendanceBody.parse(rawBody ?? {});
  const [s] = await query<Row>("SELECT id, starts_at, status FROM batch_sessions WHERE id = ? AND batch_id = ?", [sessionId, batchId]);
  if (!s) throw new HttpError(404, "Session not found.");
  if (body.status === "held" && new Date(s.starts_at).getTime() > Date.now() + 15 * 60_000) {
    throw new HttpError(400, "This session hasn't started yet. Attendance can be marked from the start time.");
  }
  const members = await query<Row>("SELECT id FROM batch_members WHERE batch_id = ?", [batchId]);
  const valid = new Set(members.map(m => m.id));
  for (const r of body.records) {
    if (!valid.has(r.memberId)) throw new HttpError(400, "A student in the list is not in this batch.");
  }
  await tx(async c => {
    await c.execute("UPDATE batch_sessions SET status = ? WHERE id = ?", [body.status, sessionId]);
    if (body.status === "cancelled") {
      await c.execute("DELETE FROM batch_attendance WHERE session_id = ?", [sessionId]);
      return;
    }
    for (const r of body.records) {
      await c.execute(
        `INSERT INTO batch_attendance (session_id, member_id, status, marked_by) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), marked_by = VALUES(marked_by), marked_at = CURRENT_TIMESTAMP`,
        [sessionId, r.memberId, r.status, markedBy]);
    }
  });
  return { ok: true };
}

batchesRouter.post("/teaching/batches/:batchId/sessions/:sessionId/attendance", requireAuth, wrap(async (req, res) => {
  const me = await mentorFor(req);
  if (!me) throw new HttpError(403, "Only assigned mentors can mark attendance.");
  const batch = await assignedBatch(me.id, ID.parse(req.params.batchId));
  res.json(await recordAttendance(batch.id, ID.parse(req.params.sessionId), req.user!.uid, req.body));
}));

// ---------- Admin: /admin/batches, /admin/mentors (mounted behind requireAdmin) ----------

export const batchesAdminRouter = Router();
batchesAdminRouter.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

batchesAdminRouter.get("/batches", wrap(async (_req, res) => {
  const rows = await query<Row>(
    `SELECT b.*, (SELECT COUNT(*) FROM batch_members m WHERE m.batch_id = b.id) AS member_count
       FROM batches b ORDER BY b.start_date DESC, b.id DESC LIMIT 200`);
  const sessions = await sessionsByBatch(rows.map(r => r.id));
  const names = await mentorNames(rows.map(r => r.mentor_id).filter(Boolean));
  const now = new Date();
  res.json({
    batches: rows.map(b => ({
      id: b.id, title: b.title, course: b.course, status: b.status,
      mentorId: b.mentor_id ?? null, mentorName: b.mentor_id ? names.get(b.mentor_id) ?? null : null,
      memberCount: Number(b.member_count),
      startDate: istDay(new Date(b.start_date)),
      startTime: b.start_time, days: String(b.days).split(","), totalSessions: b.total_sessions,
      progress: progressOf(sessions.get(b.id) ?? [], now),
    })),
  });
}));

const createBatch = z.object({
  title: z.string().trim().min(2, "Enter a batch name").max(140),
  course: z.enum(DEMO_COURSES, { message: "Choose a course" }),
  startDate: z.string().refine(isValidDate, "Choose a valid start date"),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a start time"),
  days: z.array(z.enum(DAY_KEYS)).min(1, "Choose at least one day").max(7).transform(d => [...new Set(d)]),
  durationMin: z.coerce.number().int().min(30).max(360).default(120),
  totalSessions: z.coerce.number().int().min(1).max(30).default(10),
  mentorId: ID.nullable().optional(),
});

batchesAdminRouter.post("/batches", wrap(async (req, res) => {
  const b = createBatch.parse(req.body ?? {});
  if (b.mentorId) {
    const [m] = await query<Row>("SELECT id FROM teaching_mentors WHERE id = ? AND active = 1", [b.mentorId]);
    if (!m) throw new HttpError(400, "Choose an active mentor.");
  }
  const starts = generateSessions(b.startDate, b.startTime, b.days, b.totalSessions);
  const id = await tx(async c => {
    const [r] = await c.execute(
      "INSERT INTO batches (title, course, start_date, start_time, days, duration_min, total_sessions, mentor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [b.title, b.course, b.startDate, b.startTime, b.days.join(","), b.durationMin, b.totalSessions, b.mentorId ?? null]);
    const batchId = (r as any).insertId as number;
    for (let i = 0; i < starts.length; i++) {
      await c.execute("INSERT INTO batch_sessions (batch_id, session_no, starts_at) VALUES (?, ?, ?)", [batchId, i + 1, starts[i]]);
    }
    return batchId;
  });
  res.status(201).json({ ok: true, id });
}));

batchesAdminRouter.get("/batches/:id", wrap(async (req, res) => {
  const [b] = await query<Row>("SELECT * FROM batches WHERE id = ?", [ID.parse(req.params.id)]);
  if (!b) throw new HttpError(404, "Batch not found.");
  const detail = await batchDetail(b, { withContact: true });
  const names = await mentorNames(b.mentor_id ? [b.mentor_id] : []);
  res.json({ ...detail, mentorId: b.mentor_id ?? null, mentorName: b.mentor_id ? names.get(b.mentor_id) ?? null : null });
}));

const updateBatch = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  mentorId: ID.nullable().optional(),
  status: z.enum(["active", "cancelled"]).optional(),
});

batchesAdminRouter.post("/batches/:id", wrap(async (req, res) => {
  const id = ID.parse(req.params.id);
  const body = updateBatch.parse(req.body ?? {});
  const [b] = await query<Row>("SELECT id FROM batches WHERE id = ?", [id]);
  if (!b) throw new HttpError(404, "Batch not found.");
  if (body.mentorId) {
    const [m] = await query<Row>("SELECT id FROM teaching_mentors WHERE id = ? AND active = 1", [body.mentorId]);
    if (!m) throw new HttpError(400, "Choose an active mentor.");
  }
  if (body.title !== undefined) await exec("UPDATE batches SET title = ? WHERE id = ?", [body.title, id]);
  if (body.mentorId !== undefined) await exec("UPDATE batches SET mentor_id = ? WHERE id = ?", [body.mentorId, id]);
  if (body.status !== undefined) await exec("UPDATE batches SET status = ? WHERE id = ?", [body.status, id]);
  res.json({ ok: true });
}));

const memberBody = z.object({
  name: z.string().trim().min(2, "Enter the student's name").max(120),
  email: EMAIL,
  phone: PHONE,
  demoId: ID.optional(),
});

batchesAdminRouter.post("/batches/:id/members", wrap(async (req, res) => {
  const batchId = ID.parse(req.params.id);
  const body = memberBody.parse(req.body ?? {});
  const [b] = await query<Row>("SELECT id FROM batches WHERE id = ?", [batchId]);
  if (!b) throw new HttpError(404, "Batch not found.");
  try {
    const r = await exec(
      "INSERT INTO batch_members (batch_id, email, name, phone, demo_id) VALUES (?, ?, ?, ?, ?)",
      [batchId, body.email, body.name, body.phone, body.demoId ?? null]);
    res.status(201).json({ ok: true, id: Number(r.insertId) });
  } catch (e: any) {
    if (e?.code === "ER_DUP_ENTRY") throw new HttpError(409, "This student is already in this batch.");
    throw e;
  }
}));

batchesAdminRouter.delete("/batches/:id/members/:memberId", wrap(async (req, res) => {
  const r = await exec("DELETE FROM batch_members WHERE id = ? AND batch_id = ?", [ID.parse(req.params.memberId), ID.parse(req.params.id)]);
  if (!r.affectedRows) throw new HttpError(404, "Student not found in this batch.");
  res.json({ ok: true });
}));

batchesAdminRouter.post("/batches/:batchId/sessions/:sessionId/attendance", wrap(async (req, res) => {
  res.json(await recordAttendance(ID.parse(req.params.batchId), ID.parse(req.params.sessionId), req.user!.uid, req.body));
}));

batchesAdminRouter.get("/mentors", wrap(async (_req, res) => {
  const rows = await query<Row>("SELECT id, name, email, phone, active, uid FROM teaching_mentors ORDER BY active DESC, name");
  res.json({ mentors: rows.map(m => ({ id: m.id, name: m.name, email: m.email, phone: m.phone, active: !!m.active, signedIn: !!m.uid })) });
}));

const mentorBody = z.object({
  name: z.string().trim().min(2, "Enter the mentor's name").max(120),
  email: EMAIL,
  phone: PHONE,
  active: z.boolean().optional(),
});

batchesAdminRouter.post("/mentors", wrap(async (req, res) => {
  const body = mentorBody.parse(req.body ?? {});
  // Upsert by email: the same person is never added twice, and their sign-in link is kept
  await exec(
    `INSERT INTO teaching_mentors (email, name, phone, active) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), active = VALUES(active)`,
    [body.email, body.name, body.phone, body.active === false ? 0 : 1]);
  res.json({ ok: true });
}));

batchesAdminRouter.post("/mentors/:id", wrap(async (req, res) => {
  const body = z.object({ active: z.boolean().optional(), name: z.string().trim().min(2).max(120).optional() }).parse(req.body ?? {});
  const r = await exec(
    "UPDATE teaching_mentors SET active = COALESCE(?, active), name = COALESCE(?, name) WHERE id = ?",
    [body.active === undefined ? null : body.active ? 1 : 0, body.name ?? null, ID.parse(req.params.id)]);
  if (!r.affectedRows) throw new HttpError(404, "Mentor not found.");
  res.json({ ok: true });
}));
