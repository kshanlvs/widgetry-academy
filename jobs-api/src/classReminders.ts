// Reminders for batch classes: an email with the join link about an hour before each class,
// and a push when check-in opens (15 minutes before). Each reminder is recorded once, so a restart never sends it twice.
import { exec, query } from "./db.js";
import { canSendMail, sendMail } from "./mailer.js";
import { notifyUser, SITE } from "./notify.js";

type Row = Record<string, any>;

const CLASS_LEAD_MIN = 60;
const CHECKIN_LEAD_MIN = 15;

const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const ist = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Returns how many reminders were sent in this run. Never throws for one failed recipient. */
export async function sendClassReminders(now = new Date()): Promise<number> {
  // Off unless CLASS_REMINDERS=1. Set it only on production, so staging never emails real students.
  if (process.env.CLASS_REMINDERS !== "1") return 0;
  const sessions = await query<Row>(
    `SELECT s.id, s.session_no, s.starts_at, b.id AS batch_id, b.title, b.meeting_link
       FROM batch_sessions s JOIN batches b ON b.id = s.batch_id
      WHERE s.status = 'scheduled' AND b.status = 'active' AND s.starts_at > ? AND s.starts_at <= ?`,
    [now, addMinutes(now, CLASS_LEAD_MIN)]);
  // Check-in opens 15 minutes before start, so we send its reminder once a session is that close
  const checkinDue = await query<Row>(
    `SELECT s.id, s.session_no, s.starts_at, b.id AS batch_id, b.title
       FROM batch_sessions s JOIN batches b ON b.id = s.batch_id
      WHERE s.status = 'scheduled' AND b.status = 'active' AND s.starts_at > ? AND s.starts_at <= ?`,
    [now, addMinutes(now, CHECKIN_LEAD_MIN)]);

  let sent = 0;
  for (const s of sessions) {
    if (!(await claim(s.id, "class"))) continue;
    sent++;
    const members = await query<Row>("SELECT uid, name, email FROM batch_members WHERE batch_id = ?", [s.batch_id]);
    const when = ist(new Date(s.starts_at));
    const link = s.meeting_link && /^https:\/\//i.test(s.meeting_link) ? s.meeting_link : null;
    for (const m of members) {
      if (canSendMail() && m.email) {
        const first = String(m.name || "").trim().split(/\s+/)[0] || "there";
        const text = [
          `Hi ${first},`,
          "",
          `Session ${s.session_no} of ${s.title} starts at ${when} IST, in about an hour.`,
          link ? `Join here: ${link}` : "Your mentor will share the join link shortly.",
          "",
          `Check-in opens 15 minutes before class. Details: ${SITE}/pages/dashboard.html`,
          "",
          "See you in class,",
          "Widgetry Academy",
        ].join("\n");
        sendMail({ to: m.email, subject: `Session ${s.session_no} starts at ${when} IST`, text }).catch(e => console.warn(`[reminders] email failed: ${e?.message}`));
      }
      if (m.uid) void notifyUser(m.uid, { title: `Session ${s.session_no} starts soon`, body: `${s.title} · ${when} IST`, link: "/pages/dashboard.html", data: { type: "class", batchId: String(s.batch_id) } });
    }
  }

  for (const s of checkinDue) {
    if (!(await claim(s.id, "checkin"))) continue;
    sent++;
    const members = await query<Row>("SELECT uid FROM batch_members WHERE batch_id = ?", [s.batch_id]);
    for (const m of members) {
      if (m.uid) void notifyUser(m.uid, { title: "Check-in is open", body: `Session ${s.session_no} · enter the code your mentor shows in class`, link: "/pages/dashboard.html", data: { type: "checkin", batchId: String(s.batch_id) } });
    }
  }
  return sent;
}

/** Records the reminder. Returns false if it was already sent (another run got there first). */
async function claim(sessionId: number, kind: "class" | "checkin"): Promise<boolean> {
  const r = await exec("INSERT IGNORE INTO batch_session_reminders (session_id, kind) VALUES (?, ?)", [sessionId, kind]);
  return r.affectedRows === 1;
}
