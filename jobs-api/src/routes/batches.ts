// Batch tracking: students see their own progress, mentors record attendance for their batches,
// and admins set up batches, mentors and students. Every route checks who is asking.
import { Router, type Request } from "express";
import { z } from "zod";
import { query, exec, tx } from "../db.js";
import { wrap, HttpError } from "../errors.js";
import { requireAuth } from "../auth.js";
import rateLimit from "express-rate-limit";
import { checkinWindow, checkinStatus, codesMatch, newCheckinCode } from "../checkin.js";
import { assignEnrollment, dayLimitProblem, getBatchSettings, saveBatchSettings, syncPaidEnrollments, unassignEnrollment } from "../enrollments.js";
import { store } from "../payments.js";
import { assertCourseKey } from "../courses.js";
import { fillWaitingList } from "../enrollments.js";
import { DAY_KEYS, generateSessions, isValidDate, istToUtc, istDay, daysBetween } from "../batchTime.js";
import { canSendMail, sendMail } from "../mailer.js";

type Row = Record<string, any>;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const lower = (v: string) => v.trim().toLowerCase();

const EMAIL = z.string().trim().max(190).transform(lower).pipe(z.string().email("Enter a valid email"));
const PHONE = z.string().trim().max(20).transform(v => v.replace(/[^\d+]/g, "")).optional().transform(v => v || null);
const ID = z.coerce.number().int().positive();

// ---------- Who is asking ----------

/** The mentor for the signed-in user: an active account in the mentor directory (interviewers). */
async function mentorFor(req: Request): Promise<{ uid: string; name: string } | null> {
  const [m] = await query<Row>("SELECT uid, name FROM interviewers WHERE uid = ? AND active = 1", [req.user!.uid]);
  return m ? { uid: m.uid, name: m.name } : null;
}

/** Links student rows to this account when the verified email matches, then returns nothing; callers query by uid. */
async function linkStudent(req: Request) {
  const u = req.user!;
  if (u.email && u.emailVerified) {
    await exec("UPDATE batch_members SET uid = ? WHERE email = ? AND uid IS NULL", [u.uid, lower(u.email)]);
  }
}

// ---------- Progress, computed from the sessions ----------

interface Session { id: number; batch_id: number; session_no: number; starts_at: Date; status: "scheduled" | "held" | "cancelled"; checkin_code?: string | null }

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
    `SELECT id, batch_id, session_no, starts_at, status, checkin_code FROM batch_sessions WHERE batch_id IN (${batchIds.map(() => "?").join(",")}) ORDER BY batch_id, session_no`,
    batchIds);
  for (const r of rows) {
    const arr = map.get(r.batch_id) ?? [];
    arr.push({ ...r, starts_at: new Date(r.starts_at) });
    map.set(r.batch_id, arr);
  }
  return map;
}

async function mentorNames(uids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!uids.length) return map;
  const rows = await query<Row>(`SELECT uid, name FROM interviewers WHERE uid IN (${uids.map(() => "?").join(",")})`, uids);
  for (const r of rows) map.set(r.uid, r.name);
  return map;
}

// ---------- Student: /me/batches ----------

export const batchesRouter = Router();
batchesRouter.use(["/me/batches", "/teaching"], (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

batchesRouter.get("/me/batches", requireAuth, wrap(async (req, res) => {
  await linkStudent(req);
  const mine = await query<Row>(
    `SELECT m.id AS member_id, b.id, b.title, b.course, b.status, b.mentor_uid, b.total_sessions, b.start_time, b.days, b.duration_min, b.meeting_link
       FROM batch_members m JOIN batches b ON b.id = m.batch_id
      WHERE m.uid = ? ORDER BY b.start_date DESC LIMIT 20`, [req.user!.uid]);
  const now = new Date();
  const sessions = await sessionsByBatch(mine.map(b => b.id));
  const names = await mentorNames(mine.map(b => b.mentor_uid).filter(Boolean));
  const att = mine.length ? await query<Row>(
    `SELECT a.session_id, a.status FROM batch_attendance a
       JOIN batch_sessions s ON s.id = a.session_id
      WHERE a.member_id IN (${mine.map(() => "?").join(",")})`, mine.map(b => b.member_id)) : [];
  const attendanceBySession = new Map(att.map(a => [a.session_id, a.status as string]));

  res.json({
    batches: mine.map(b => {
      const list = sessions.get(b.id) ?? [];
      const mySessions = list.map(s => ({
        id: s.id,
        no: s.session_no,
        startsAt: iso(s.starts_at),
        state: sessionState(s, now),
        myAttendance: attendanceBySession.get(s.id) ?? null,
        checkinOpen: s.status !== "cancelled" && !attendanceBySession.has(s.id) && checkinWindow(new Date(s.starts_at), now).open,
      }));
      const recorded = mySessions.filter(s => s.myAttendance);
      const attended = recorded.filter(s => s.myAttendance !== "absent").length;
      return {
        id: b.id,
        title: b.title,
        course: b.course,
        status: b.status,
        mentorName: b.mentor_uid ? names.get(b.mentor_uid) ?? null : null,
        meetingLink: b.status === "active" ? b.meeting_link ?? null : null,
        progress: progressOf(list, now),
        attendance: { attended, missed: recorded.length - attended },
        sessions: mySessions,
      };
    }),
  });
}));

// ---------- Student self check-in with the daily code ----------

const checkinLimit = rateLimit({ windowMs: 10 * 60_000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Wait a few minutes and try again." } });
const checkinBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code shown in class.") });

batchesRouter.post("/me/batches/:batchId/sessions/:sessionId/checkin", requireAuth, checkinLimit, wrap(async (req, res) => {
  const body = checkinBody.parse(req.body ?? {});
  const batchId = ID.parse(req.params.batchId);
  const sessionId = ID.parse(req.params.sessionId);
  const [m] = await query<Row>("SELECT id FROM batch_members WHERE batch_id = ? AND uid = ?", [batchId, req.user!.uid]);
  if (!m) throw new HttpError(403, "You are not enrolled in this batch.");
  const [s] = await query<Row>("SELECT id, starts_at, status, checkin_code FROM batch_sessions WHERE id = ? AND batch_id = ?", [sessionId, batchId]);
  if (!s) throw new HttpError(404, "Session not found.");
  if (s.status === "cancelled") throw new HttpError(400, "This session was cancelled.");
  const now = new Date();
  const start = new Date(s.starts_at);
  const w = checkinWindow(start, now);
  if (now < w.opensAt) {
    const when = w.opensAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
    throw new HttpError(400, `Check-in opens at ${when} IST.`);
  }
  if (!w.open) throw new HttpError(400, "Check-in is closed for this session. Ask your mentor to mark your attendance.");
  if (!s.checkin_code) throw new HttpError(400, "Check-in is not open yet. Ask your mentor for the code.");
  if (!codesMatch(body.code, s.checkin_code)) throw new HttpError(400, "That code is wrong. Check the code shown in class.");
  const [existing] = await query<Row>("SELECT status FROM batch_attendance WHERE session_id = ? AND member_id = ?", [sessionId, m.id]);
  if (existing) throw new HttpError(409, "Attendance is already recorded for this session.");
  const status = checkinStatus(start, now);
  await tx(async c => {
    await c.execute("INSERT INTO batch_attendance (session_id, member_id, status, marked_by) VALUES (?, ?, ?, ?)", [sessionId, m.id, status, req.user!.uid]);
    await c.execute("UPDATE batch_sessions SET status = 'held' WHERE id = ? AND status = 'scheduled'", [sessionId]);
  });
  res.json({ ok: true, status });
}));

async function issueCheckinCode(batchId: number, sessionId: number) {
  const [s] = await query<Row>("SELECT id, status FROM batch_sessions WHERE id = ? AND batch_id = ?", [sessionId, batchId]);
  if (!s) throw new HttpError(404, "Session not found.");
  if (s.status === "cancelled") throw new HttpError(400, "This session is cancelled.");
  const code = newCheckinCode();
  await exec("UPDATE batch_sessions SET checkin_code = ?, checkin_code_at = NOW() WHERE id = ?", [code, sessionId]);
  return { code };
}

batchesRouter.post("/teaching/batches/:batchId/sessions/:sessionId/checkin-code", requireAuth, wrap(async (req, res) => {
  const me = await mentorFor(req);
  if (!me) throw new HttpError(403, "Only assigned mentors can open check-in.");
  const batch = await assignedBatch(me.uid, ID.parse(req.params.batchId));
  res.json(await issueCheckinCode(batch.id, ID.parse(req.params.sessionId)));
}));

// ---------- Mentor: /teaching/batches ----------

/** Loads a batch and checks the mentor is assigned to it. Admins use the admin routes. */
async function assignedBatch(mentorUid: string, batchId: number) {
  const [b] = await query<Row>("SELECT * FROM batches WHERE id = ? AND mentor_uid = ?", [batchId, mentorUid]);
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
    meetingLink: batch.status === "active" ? batch.meeting_link ?? null : null,
    days: String(batch.days).split(","),
    durationMin: batch.duration_min,
    progress: progressOf(list, now),
    sessions: list.map(s => ({
      id: s.id,
      no: s.session_no,
      startsAt: iso(s.starts_at),
      status: s.status,
      state: sessionState(s, now),
      checkinCode: s.checkin_code ?? null,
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
  const rows = await query<Row>("SELECT * FROM batches WHERE mentor_uid = ? ORDER BY start_date DESC LIMIT 50", [me.uid]);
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
  const batch = await assignedBatch(me.uid, ID.parse(req.params.id));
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
  const batch = await assignedBatch(me.uid, ID.parse(req.params.batchId));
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
  const names = await mentorNames(rows.map(r => r.mentor_uid).filter(Boolean));
  const now = new Date();
  res.json({
    batches: rows.map(b => ({
      id: b.id, title: b.title, course: b.course, status: b.status,
      mentorUid: b.mentor_uid ?? null, mentorName: b.mentor_uid ? names.get(b.mentor_uid) ?? null : null,
      memberCount: Number(b.member_count),
      startDate: istDay(new Date(b.start_date)),
      startTime: b.start_time, days: String(b.days).split(","), totalSessions: b.total_sessions,
      progress: progressOf(sessions.get(b.id) ?? [], now),
    })),
  });
}));

const isHttpsLink = (l: string) => /^https:\/\//i.test(l);

type LinkBatch = { id: number; title: string; days: string; start_time: string; duration_min: number; meeting_link: string | null };

function linkEmailText(name: string, b: LinkBatch) {
  const first = (name || "").trim().split(/\s+/)[0] || "there";
  const days = b.days.split(",").map(d => d.charAt(0).toUpperCase() + d.slice(1)).join(", ");
  return [
    `Hi ${first},`,
    "",
    `Here is the daily class link for ${b.title}.`,
    "",
    `Join: ${b.meeting_link}`,
    "",
    `Classes: ${days} at ${b.start_time} IST, ${b.duration_min} minutes. The same link works every day.`,
    "Please join a few minutes early. Reply to this email if you have any trouble joining.",
    "",
    "Widgetry Academy",
  ].join("\n");
}

/**
 * Emails the batch's current link to each student who has not received this exact link yet.
 * With onlyMemberId, only that student is considered (used when a student is added).
 * A student's record is updated only after their email is sent, so a failed send is retried on the next save.
 */
async function sendMeetingLink(batch: LinkBatch, onlyMemberId?: number): Promise<{ sent: number; failed: number; notConfigured: boolean }> {
  if (!batch.meeting_link) return { sent: 0, failed: 0, notConfigured: false };
  const members = await query<Row>(
    `SELECT id, name, email, link_sent FROM batch_members WHERE batch_id = ?${onlyMemberId ? " AND id = ?" : ""}`,
    onlyMemberId ? [batch.id, onlyMemberId] : [batch.id]);
  const due = members.filter(m => m.link_sent !== batch.meeting_link);
  if (!due.length) return { sent: 0, failed: 0, notConfigured: false };
  if (!canSendMail()) return { sent: 0, failed: due.length, notConfigured: true };
  let sent = 0, failed = 0;
  for (const m of due) {
    try {
      await sendMail({
        to: m.email,
        subject: `Daily class link: ${batch.title}`,
        text: linkEmailText(m.name, batch),
        replyTo: "kishantechdev@gmail.com",
      });
      await exec("UPDATE batch_members SET link_sent = ? WHERE id = ?", [batch.meeting_link, m.id]);
      sent++;
    } catch (e: any) {
      console.warn(`[batches] link email to member ${m.id} failed: ${e?.message}`);
      failed++;
    }
  }
  return { sent, failed, notConfigured: false };
}

type MentorBatch = LinkBatch & { mentor_name: string | null; mentor_email: string | null; mentor_link_sent: string | null };

function mentorEmailText(b: MentorBatch) {
  const first = (b.mentor_name || "").trim().split(/\s+/)[0] || "there";
  const days = b.days.split(",").map(d => d.charAt(0).toUpperCase() + d.slice(1)).join(", ");
  return [
    `Hi ${first},`,
    "",
    `Here is the daily class link for ${b.title}, the batch you are mentoring.`,
    "",
    `Join: ${b.meeting_link}`,
    "",
    `Classes: ${days} at ${b.start_time} IST, ${b.duration_min} minutes. The same link works every day.`,
    "Please join a few minutes early. Reply to this email if you have any trouble joining.",
    "",
    "Widgetry Academy",
  ].join("\n");
}

/** Emails the batch's link to its mentor, once per link. Does nothing without a mentor email or a link. */
async function sendMentorLink(batchId: number): Promise<{ sent: number; failed: number; notConfigured: boolean }> {
  const [b] = await query<MentorBatch>(
    "SELECT id, title, days, start_time, duration_min, meeting_link, mentor_name, mentor_email, mentor_link_sent FROM batches WHERE id = ?", [batchId]);
  if (!b || !b.meeting_link || !b.mentor_email || b.mentor_link_sent === b.meeting_link) return { sent: 0, failed: 0, notConfigured: false };
  if (!canSendMail()) return { sent: 0, failed: 1, notConfigured: true };
  try {
    await sendMail({
      to: b.mentor_email,
      subject: `Daily class link (mentor): ${b.title}`,
      text: mentorEmailText(b),
      replyTo: "kishantechdev@gmail.com",
    });
    await exec("UPDATE batches SET mentor_link_sent = ? WHERE id = ?", [b.meeting_link, batchId]);
    return { sent: 1, failed: 0, notConfigured: false };
  } catch (e: any) {
    console.warn(`[batches] mentor link email for batch ${batchId} failed: ${e?.message}`);
    return { sent: 0, failed: 1, notConfigured: false };
  }
}

const optionalMentorEmail = (v: string | null | undefined) => {
  if (!v) return null;
  const e = v.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, "Enter a valid mentor email.");
  return e;
};

const createBatch = z.object({
  title: z.string().trim().min(2, "Enter a batch name").max(140),
  course: z.string().trim().min(1, "Choose a course").max(40, "Choose a course"),
  startDate: z.string().refine(isValidDate, "Choose a valid start date"),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a start time"),
  days: z.array(z.enum(DAY_KEYS)).min(1, "Choose at least one day").max(7).transform(d => [...new Set(d)]),
  durationMin: z.coerce.number().int().min(30).max(360).default(120),
  totalSessions: z.coerce.number().int().min(1).max(30).default(10),
  mentorUid: z.string().trim().min(1).max(128).nullable().optional(),
  meetingLink: z.string().trim().max(400).nullable().optional(),
  mentorName: z.string().trim().max(120).nullable().optional(),
  mentorEmail: z.string().trim().max(190).nullable().optional(),
});

batchesAdminRouter.post("/batches", wrap(async (req, res) => {
  const b = createBatch.parse(req.body ?? {});
  b.course = await assertCourseKey(b.course, { batches: true });
  if (b.mentorUid) {
    const [m] = await query<Row>("SELECT uid FROM interviewers WHERE uid = ? AND active = 1", [b.mentorUid]);
    if (!m) throw new HttpError(400, "Choose an active mentor from the Mentors tab.");
  }
  const link = b.meetingLink || null;
  if (link && !isHttpsLink(link)) throw new HttpError(400, "The meeting link must start with https://");
  const mentorEmail = optionalMentorEmail(b.mentorEmail);
  const mentorName = b.mentorName?.trim() || null;
  const { batchesPerDay } = await getBatchSettings();
  const [{ n: startingThatDay }] = await query<Row>("SELECT COUNT(*) AS n FROM batches WHERE start_date = ? AND status = 'active'", [b.startDate]);
  const dayProblem = dayLimitProblem(Number(startingThatDay), batchesPerDay, b.startDate);
  if (dayProblem) throw new HttpError(409, dayProblem);
  const starts = generateSessions(b.startDate, b.startTime, b.days, b.totalSessions);
  const id = await tx(async c => {
    const [r] = await c.execute(
      "INSERT INTO batches (title, course, start_date, start_time, days, duration_min, total_sessions, mentor_uid, meeting_link, mentor_name, mentor_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [b.title, b.course, b.startDate, b.startTime, b.days.join(","), b.durationMin, b.totalSessions, b.mentorUid ?? null, link, mentorName, mentorEmail]);
    const batchId = (r as any).insertId as number;
    for (let i = 0; i < starts.length; i++) {
      await c.execute("INSERT INTO batch_sessions (batch_id, session_no, starts_at) VALUES (?, ?, ?)", [batchId, i + 1, starts[i]]);
    }
    await c.execute("INSERT INTO batch_mentor_history (batch_id, from_session_no, mentor_uid, mentor_name, mentor_email) VALUES (?, 1, ?, ?, ?)", [batchId, b.mentorUid ?? null, mentorName, mentorEmail]);
    return batchId;
  });
  const mentorMail = await sendMentorLink(id);
  // Paid students of this course who were waiting for a batch are placed now, in the order they paid
  const placed = await fillWaitingList(id).catch((e: any) => { console.warn(`[batches] fill waiting list for ${id} failed: ${e?.message}`); return 0; });
  res.status(201).json({ ok: true, id, mentorMail, placed });
}));

batchesAdminRouter.get("/batches/:id", wrap(async (req, res) => {
  const [b] = await query<Row>("SELECT * FROM batches WHERE id = ?", [ID.parse(req.params.id)]);
  if (!b) throw new HttpError(404, "Batch not found.");
  const detail = await batchDetail(b, { withContact: true });
  const names = await mentorNames(b.mentor_uid ? [b.mentor_uid] : []);
  const history = await query<Row>("SELECT from_session_no, mentor_uid, mentor_name, mentor_email, created_at FROM batch_mentor_history WHERE batch_id = ? ORDER BY from_session_no, id", [b.id]);
  res.json({ ...detail, mentorUid: b.mentor_uid ?? null, mentorName: b.mentor_uid ? names.get(b.mentor_uid) ?? null : null,
    batchMentorName: b.mentor_name ?? null, batchMentorEmail: b.mentor_email ?? null,
    mentorHistory: history.map(h => ({ fromSession: Number(h.from_session_no), mentorUid: h.mentor_uid ?? null, mentorName: h.mentor_name ?? null, mentorEmail: h.mentor_email ?? null, changedAt: h.created_at })) });
}));

const updateBatch = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  mentorUid: z.string().trim().min(1).max(128).nullable().optional(),
  meetingLink: z.string().trim().max(400).nullable().optional(),
  mentorName: z.string().trim().max(120).nullable().optional(),
  mentorEmail: z.string().trim().max(190).nullable().optional(),
  status: z.enum(["active", "cancelled"]).optional(),
  // The first session the new mentor teaches. Left out: the next one that has not happened yet.
  fromSession: z.coerce.number().int().min(1).max(30).optional(),
});

batchesAdminRouter.post("/batches/:id", wrap(async (req, res) => {
  const id = ID.parse(req.params.id);
  const body = updateBatch.parse(req.body ?? {});
  const [b] = await query<Row>("SELECT id, mentor_uid, mentor_name, mentor_email FROM batches WHERE id = ?", [id]);
  if (!b) throw new HttpError(404, "Batch not found.");
  if (body.mentorUid) {
    const [m] = await query<Row>("SELECT uid FROM interviewers WHERE uid = ? AND active = 1", [body.mentorUid]);
    if (!m) throw new HttpError(400, "Choose an active mentor from the Mentors tab.");
  }
  if (body.title !== undefined) await exec("UPDATE batches SET title = ? WHERE id = ?", [body.title, id]);
  if (body.meetingLink !== undefined) {
    const link = body.meetingLink || null;
    if (link && !isHttpsLink(link)) throw new HttpError(400, "The meeting link must start with https://");
    await exec("UPDATE batches SET meeting_link = ? WHERE id = ?", [link, id]);
  }
  if (body.mentorName !== undefined) await exec("UPDATE batches SET mentor_name = ? WHERE id = ?", [body.mentorName?.trim() || null, id]);
  if (body.mentorEmail !== undefined) await exec("UPDATE batches SET mentor_email = ? WHERE id = ?", [optionalMentorEmail(body.mentorEmail), id]);
  if (body.mentorUid !== undefined) await exec("UPDATE batches SET mentor_uid = ? WHERE id = ?", [body.mentorUid, id]);
  if (body.status !== undefined) await exec("UPDATE batches SET status = ? WHERE id = ?", [body.status, id]);
  // A new mentor starts a new history row: earlier sessions keep the mentor who taught them
  const [now] = await query<Row>("SELECT mentor_uid, mentor_name, mentor_email FROM batches WHERE id = ?", [id]);
  if (now && (now.mentor_uid !== b.mentor_uid || now.mentor_name !== b.mentor_name || now.mentor_email !== b.mentor_email)) {
    const [nx] = await query<Row>("SELECT MIN(session_no) AS n, (SELECT MAX(session_no) FROM batch_sessions WHERE batch_id = ?) AS last FROM batch_sessions WHERE batch_id = ? AND status = 'scheduled' AND starts_at > UTC_TIMESTAMP()", [id, id]);
    const from = body.fromSession ?? (nx?.n != null ? Number(nx.n) : Number(nx?.last ?? 0) + 1);
    await exec("INSERT INTO batch_mentor_history (batch_id, from_session_no, mentor_uid, mentor_name, mentor_email) VALUES (?, ?, ?, ?, ?)",
      [id, Math.min(Math.max(from, 1), 255), now.mentor_uid ?? null, now.mentor_name ?? null, now.mentor_email ?? null]);
  }
  let mail = { sent: 0, failed: 0, notConfigured: false };
  if (body.meetingLink) {
    const [fresh] = await query<LinkBatch>("SELECT id, title, days, start_time, duration_min, meeting_link FROM batches WHERE id = ?", [id]);
    mail = await sendMeetingLink(fresh);
  }
  const mentorMail = await sendMentorLink(id);
  res.json({ ok: true, mail, mentorMail });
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
  const [b] = await query<LinkBatch>("SELECT id, title, days, start_time, duration_min, meeting_link FROM batches WHERE id = ?", [batchId]);
  if (!b) throw new HttpError(404, "Batch not found.");
  const { capacity } = await getBatchSettings();
  const [{ n: memberCount }] = await query<Row>("SELECT COUNT(*) AS n FROM batch_members WHERE batch_id = ?", [batchId]);
  if (Number(memberCount) >= capacity) throw new HttpError(409, `This batch is full (${capacity} students).`);
  try {
    const r = await exec(
      "INSERT INTO batch_members (batch_id, email, name, phone, demo_id) VALUES (?, ?, ?, ?, ?)",
      [batchId, body.email, body.name, body.phone, body.demoId ?? null]);
    const memberId = Number(r.insertId);
    // If this student already paid for this course and isn't in a batch yet, link their paid record to this batch
    await exec(
      `UPDATE course_enrollments e JOIN batches bt ON bt.id = ?
          SET e.batch_id = ? WHERE e.email = ? AND e.course = bt.course AND e.batch_id IS NULL AND e.status <> 'refunded'`,
      [batchId, batchId, body.email.toLowerCase()]);
    const mail = await sendMeetingLink(b, memberId);
    res.status(201).json({ ok: true, id: memberId, mail });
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

// Sends the batch's current link to every student again (clears their "sent" record first).
batchesAdminRouter.post("/batches/:id/resend-link", wrap(async (req, res) => {
  const id = ID.parse(req.params.id);
  const [b] = await query<LinkBatch>("SELECT id, title, days, start_time, duration_min, meeting_link FROM batches WHERE id = ?", [id]);
  if (!b) throw new HttpError(404, "Batch not found.");
  if (!b.meeting_link) throw new HttpError(400, "Save a meeting link for this batch first.");
  await exec("UPDATE batch_members SET link_sent = NULL WHERE batch_id = ?", [id]);
  const mail = await sendMeetingLink(b);
  res.json({ ok: true, mail });
}));

batchesAdminRouter.post("/batches/:batchId/sessions/:sessionId/attendance", wrap(async (req, res) => {
  res.json(await recordAttendance(ID.parse(req.params.batchId), ID.parse(req.params.sessionId), req.user!.uid, req.body));
}));

batchesAdminRouter.post("/batches/:batchId/sessions/:sessionId/checkin-code", wrap(async (req, res) => {
  res.json(await issueCheckinCode(ID.parse(req.params.batchId), ID.parse(req.params.sessionId)));
}));

// ---------- Paid students, batch assignment and batch limits ----------

batchesAdminRouter.get("/enrollments", wrap(async (req, res) => {
  const course = typeof req.query.course === "string" && req.query.course ? req.query.course : null;
  const rows = await query<Row>(
    `SELECT e.id, e.uid, e.course, e.name, e.email, e.phone, e.status, e.amount_paid, e.batch_id, e.synced_at,
            b.title AS batch_title, b.status AS batch_status, b.start_date AS batch_start
       FROM course_enrollments e LEFT JOIN batches b ON b.id = e.batch_id
      ${course ? "WHERE e.course = ?" : ""}
      ORDER BY (e.batch_id IS NULL) DESC, e.name`,
    course ? [course] : []);
  res.json({
    students: rows.map(r => ({
      id: r.id, uid: r.uid, course: r.course, name: r.name, email: r.email, phone: r.phone,
      status: r.status, amountPaid: r.amount_paid === null ? null : Number(r.amount_paid),
      batchId: r.batch_id ?? null, batchTitle: r.batch_title ?? null, batchStatus: r.batch_status ?? null,
      batchStart: r.batch_start ? istDay(new Date(r.batch_start)) : null,
    })),
  });
}));

batchesAdminRouter.post("/enrollments/sync", wrap(async (_req, res) => {
  const result = await syncPaidEnrollments(uid => store().get(uid).catch(() => null), "flutter-10-days");
  res.json({ ok: true, ...result });
}));

batchesAdminRouter.post("/enrollments/:id/assign", wrap(async (req, res) => {
  const body = z.object({ batchId: ID }).parse(req.body ?? {});
  const { capacity } = await getBatchSettings();
  res.json(await assignEnrollment(ID.parse(req.params.id), body.batchId, capacity));
}));

batchesAdminRouter.post("/enrollments/:id/unassign", wrap(async (req, res) => {
  res.json(await unassignEnrollment(ID.parse(req.params.id)));
}));

batchesAdminRouter.get("/settings/batches", wrap(async (_req, res) => {
  res.json(await getBatchSettings());
}));

batchesAdminRouter.post("/settings/batches", wrap(async (req, res) => {
  const body = z.object({
    capacity: z.coerce.number().int().min(1, "Capacity must be at least 1").max(30, "Capacity can be at most 30"),
    batchesPerDay: z.coerce.number().int().min(1, "At least 1 batch a day").max(10, "At most 10 batches a day"),
  }).parse(req.body ?? {});
  res.json(await saveBatchSettings(body.capacity, body.batchesPerDay));
}));

// The mentor directory is the interviewers table, managed in the admin Mentors tab.
batchesAdminRouter.get("/mentors", wrap(async (_req, res) => {
  const rows = await query<Row>("SELECT uid, name, email, title, active FROM interviewers ORDER BY active DESC, name");
  res.json({ mentors: rows.map(m => ({ uid: m.uid, name: m.name, email: m.email, title: m.title, active: !!m.active })) });
}));
