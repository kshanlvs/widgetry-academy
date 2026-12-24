// Emails about job posts: the admin hears about anything waiting for review, employers hear about their own jobs.
// A failed email is retried, then logged. It never fails the request that caused it.
import { config } from "./config.js";
import { exec, query } from "./db.js";
import { canSendMail, sendMail, type Mail } from "./mailer.js";
import { notifyUser, SITE } from "./notify.js";

type Mailer = (m: Mail) => Promise<void>;
let override: Mailer | null = null;
/** Tests replace the mailer. */
export function setJobMailer(m: Mailer | null) { override = m; }

/** Can this server send job emails at all? */
export const canMailJobs = () => !!override || canSendMail();

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const MY_JOBS = `${SITE}/employer.html`;
const ADMIN_JOBS = `${SITE}/admin.html`;
const REPLY_TO = () => process.env.ADMIN_NOTIFY_EMAIL || "kishantechdev@gmail.com";
const day = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

async function deliver(m: Mail): Promise<boolean> {
  if (!override && !canSendMail()) return false;
  const mail = { ...m, subject: oneLine(m.subject) };
  for (let attempt = 1; ; attempt++) {
    try { await (override ?? sendMail)(mail); return true; }
    catch (e: any) {
      if (attempt === 3) { console.warn(`[jobs] email failed: ${e?.message}`); return false; }
      await new Promise(r => setTimeout(r, override ? 1 : attempt * 2000));
    }
  }
}

export interface JobInfo { title: string; company: string; publicId: string }

// ---------- To the admin ----------

export function mailAdmin(kind: "new" | "changed" | "edit" | "repost" | "reported", j: JobInfo, contact?: string | null) {
  const what = { new: "New job to review", changed: "Job changed, please review", edit: "Changes to a live job to review", repost: "Job posted again, please review", reported: "Job hidden after 3 reports" }[kind];
  return deliver({
    to: REPLY_TO(), subject: `${what}: ${j.title} at ${j.company}`,
    text: [`${j.title} at ${j.company}`, "",
      kind === "edit" ? "The job is still live as it was. The changes appear once you approve them." : kind === "reported" ? "It is off the site until you review it." : "It goes live when you approve it.",
      ...(contact ? [`Contact: ${contact}`] : []), "", `Review it in Admin → Jobs: ${ADMIN_JOBS}`].join("\n"),
  });
}

// ---------- To the employer ----------

export const mailCode = (to: string, code: string, minutes: number) => deliver({
  to, subject: `${code} is your Widgetry Jobs code`,
  text: ["Hello,", `Your code is ${code}`, `Enter it on the job form to confirm this is your work email. It works for ${minutes} minutes.`, "Didn't ask for this? You can ignore this email. Someone may have typed your address by mistake.", "Widgetry Jobs"].join("\n\n"),
});


const EMPLOYER = {
  received: (j: JobInfo) => ({ subject: `We received your job: ${j.title}`, body: ["Thanks for posting on Widgetry Jobs. We review every job, usually within 24 hours, and will email you when it's live.", `You can edit it any time: ${MY_JOBS}`] }),
  live: (j: JobInfo) => ({ subject: `Your job is live: ${j.title}`, body: [`${j.title} is now on Widgetry Jobs:`, `${SITE}/job.html?id=${j.publicId}`, `Hired someone? Mark it filled so people stop applying: ${MY_JOBS}`] }),
  rejected: (j: JobInfo, reason?: string | null) => ({ subject: `Your job needs changes: ${j.title}`, body: [`${j.title} isn't live yet.${reason ? ` Here is what to change: ${reason}` : ""}`, `Edit it and submit it again: ${MY_JOBS}`] }),
  editLive: (j: JobInfo) => ({ subject: `Your changes are live: ${j.title}`, body: ["Your changes to the job are now on Widgetry Jobs:", `${SITE}/job.html?id=${j.publicId}`] }),
  editRejected: (j: JobInfo, reason?: string | null) => ({ subject: `Your changes weren't approved: ${j.title}`, body: [`Your job is still live as it was before.${reason ? ` About the changes: ${reason}` : ""}`, `Edit it again: ${MY_JOBS}`] }),
  expiring: (j: JobInfo, extra?: string | null) => ({ subject: `Your job closes on ${extra}: ${j.title}`, body: [`${j.title} will stop taking applications on ${extra}.`, `Still hiring? Press "Renew for 30 days": ${MY_JOBS}`, "Already hired? You can mark it filled on the same page."] }),
} satisfies Record<string, (j: JobInfo, extra?: string | null) => { subject: string; body: string[] }>;

/** Only for jobs an employer posted. Jobs the admin added carry other companies' contacts, who never asked for emails. */
export const isEmployerJob = (uid: string | null | undefined) => !!uid && !config.adminUids.includes(uid);

export function mailEmployer(kind: keyof typeof EMPLOYER, to: string | null | undefined, j: JobInfo, extra?: string | null) {
  if (!to) return Promise.resolve(false);
  const m = (EMPLOYER[kind] as (j: JobInfo, extra?: string | null) => { subject: string; body: string[] })(j, extra);
  return deliver({ to, replyTo: REPLY_TO(), subject: m.subject, text: ["Hello,", ...m.body, "Widgetry Jobs"].join("\n\n") });
}

// ---------- Reminders (run every hour by server.ts) ----------

async function claim(jobId: number, kind: string, ref: string) {
  return (await exec("INSERT IGNORE INTO job_notices (job_id, kind, ref) VALUES (?, ?, ?)", [jobId, kind, ref])).affectedRows === 1;
}
const release = (jobId: number, kind: string, ref: string) => exec("DELETE FROM job_notices WHERE job_id = ? AND kind = ? AND ref = ?", [jobId, kind, ref]);

/** Employers: 3 days before a job closes. Admin: anything that has waited 20 hours, in one email. */
export async function sendJobReminders(): Promise<number> {
  if (!override && !canSendMail()) return 0;
  let sent = 0;
  // Like class reminders, only where this is switched on (production), so staging never emails real people by itself
  if ((process.env.JOB_REMINDERS ?? process.env.CLASS_REMINDERS) === "1") {
    const closing = await query(`SELECT j.id, j.public_id, j.title, j.contact_email, j.posted_by_uid, j.expires_at, c.name AS company FROM jobs j JOIN companies c ON c.id = j.company_id
      WHERE j.status = 'approved' AND j.posted_by_uid IS NOT NULL AND j.expires_at > UTC_TIMESTAMP() AND j.expires_at <= UTC_TIMESTAMP() + INTERVAL 3 DAY LIMIT 200`);
    for (const r of closing) {
      if (!isEmployerJob(r.posted_by_uid)) continue;
      const at = new Date(r.expires_at), ref = at.toISOString();
      if (!(await claim(r.id, "expiring", ref))) continue;
      if (await mailEmployer("expiring", r.contact_email, { title: r.title, company: r.company, publicId: r.public_id }, day(at))) sent++;
      else await release(r.id, "expiring", ref);   // try again next hour
      void notifyUser(r.posted_by_uid, { title: "Your job closes soon", body: `${r.title} closes on ${day(at)}. Renew it if you're still hiring.`, link: MY_JOBS, data: { type: "myjobs" } });
    }
    const waiting = await query(`SELECT j.id, j.title, c.name AS company, j.updated_at AS since FROM jobs j JOIN companies c ON c.id = j.company_id
        WHERE j.status = 'pending' AND j.updated_at <= NOW() - INTERVAL 20 HOUR
      UNION ALL SELECT j.id, j.title, c.name, e.submitted_at FROM job_edits e JOIN jobs j ON j.id = e.job_id JOIN companies c ON c.id = j.company_id
        WHERE e.status = 'pending' AND j.status = 'approved' AND e.submitted_at <= UTC_TIMESTAMP() - INTERVAL 20 HOUR LIMIT 100`);
    const due: typeof waiting = [];
    for (const w of waiting) if (await claim(w.id, "waiting", new Date(w.since).toISOString())) due.push(w);
    if (due.length) {
      const ok = await deliver({ to: REPLY_TO(), subject: due.length === 1 ? `Still waiting for review: ${due[0].title}` : `${due.length} jobs still waiting for review`,
        text: ["Companies were told a review usually takes 24 hours. These are close to that:", "", ...due.map(w => `- ${w.title} at ${w.company}`), "", `Review them in Admin → Jobs: ${ADMIN_JOBS}`].join("\n") });
      if (ok) sent++; else for (const w of due) await release(w.id, "waiting", new Date(w.since).toISOString());
    }
  }
  return sent;
}
