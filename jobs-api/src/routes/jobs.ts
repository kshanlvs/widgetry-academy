// Public jobs board + employer submissions + reports
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type mysql from "mysql2/promise";
import { exec, query, tx } from "../db.js";
import { config } from "../config.js";
import { HttpError, wrap } from "../errors.js";
import { optionalAuth, requireAuth } from "../auth.js";
import { pingJob } from "../indexing.js";
import { SITE } from "../notify.js";
import { checkCode, domainMatches, emailDomain, requireVerified, sendCode } from "../workEmail.js";
import { isEmployerJob, mailAdmin, mailEmployer, type JobInfo } from "../jobMail.js";
import { categories, assertCategories } from "../categories.js";
import { jobInput, employerJobPatch, jobSearch, reportInput, publicId, hashIp, ftQuery, COMMON_SKILLS, type JobInput } from "../validate.js";

export const jobsRouter = Router();

let ftAvailable: boolean | null = null;
async function hasFulltext() {
  if (ftAvailable === null) {
    const [r] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'jobs' AND index_name = 'ft_jobs_text'").catch(() => [{ n: 0 }]);
    ftAvailable = Number(r?.n ?? 0) > 0;
  }
  return ftAvailable;
}

const LIVE = "j.status = 'approved' AND (j.expires_at IS NULL OR j.expires_at > UTC_TIMESTAMP())";
const likeEsc = (s: string) => s.replace(/[\\%_]/g, m => "\\" + m);

/** The domain of a confirmed work email that belongs to the company's own website, or null. */
export const provenDomain = (r: any): string | null => r.email_verified_at && domainMatches(r.contact_email, r.company_website) ? emailDomain(r.contact_email) : null;

export function jobOut(r: any, skills: string[] = [], detail = false) {
  const out: any = {
    id: r.public_id,
    title: r.title,
    category: r.category ?? "flutter",
    company: { name: r.company_name, website: r.company_website ?? null, // Companies are matched by name, so an employer who types a verified company's name must also prove its domain
      verified: !!r.company_verified && (!isEmployerJob(r.posted_by_uid) || !!provenDomain(r)), emailDomain: provenDomain(r) },
    type: r.job_type, mode: r.work_mode, level: r.level, city: r.city ?? null,
    salary: r.salary_min != null || r.salary_max != null ? { min: r.salary_min, max: r.salary_max, period: r.salary_period } : null,
    skills, featured: !!r.featured,
    postedAt: r.approved_at ?? r.created_at, expiresAt: r.expires_at ?? null,
    status: r.status,
  };
  if (detail) {
    out.description = r.description;
    out.apply = { url: r.apply_url ?? null, email: r.apply_email ?? null };
  }
  return out;
}

export async function skillsFor(ids: number[]) {
  const map = new Map<number, string[]>();
  if (!ids.length) return map;
  const rows = await query<{ job_id: number; skill: string }>("SELECT job_id, skill FROM job_skills WHERE job_id IN (?) ORDER BY skill", [ids]);
  for (const r of rows) (map.get(r.job_id) ?? map.set(r.job_id, []).get(r.job_id)!).push(r.skill);
  return map;
}

const SELECT_JOB = `SELECT j.*, c.name AS company_name, c.website AS company_website, c.verified AS company_verified, ev.verified_at AS email_verified_at
  FROM jobs j JOIN companies c ON c.id = j.company_id LEFT JOIN email_verifications ev ON ev.uid = j.posted_by_uid AND ev.email = j.contact_email`;

/** Insert or update a company by name and return its id. */
async function companyId(c: mysql.PoolConnection, name: string, website: string | null, uid: string | null) {
  const [res] = await c.query(
    "INSERT INTO companies (name, website) VALUES (?, ?) ON DUPLICATE KEY UPDATE website = COALESCE(website, VALUES(website)), id = LAST_INSERT_ID(id)",
    [name, website]);
  const id = (res as mysql.ResultSetHeader).insertId;
  // An employer can correct the website while every job under this name is their own; nobody can change another company's
  if (website && uid) await c.query("UPDATE companies SET website = ? WHERE id = ? AND NOT (website <=> ?) AND NOT EXISTS (SELECT 1 FROM jobs WHERE company_id = ? AND NOT (posted_by_uid <=> ?))", [website, id, website, id, uid]);
  return id;
}

/** Create a job (used by employers: pending, and by the admin: approved). */
export async function createJob(j: JobInput, opts: { uid: string | null; approved: boolean }) {
  return tx(async c => {
    const cid = await companyId(c, j.companyName, j.companyWebsite, opts.uid);
    const pid = publicId();
    const [res] = await c.query(
      `INSERT INTO jobs (public_id, company_id, category, title, job_type, work_mode, level, city, salary_min, salary_max, salary_period,
        description, apply_url, apply_email, contact_name, contact_email, posted_by_uid, status, approved_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [pid, cid, j.category, j.title, j.jobType, j.workMode, j.level, j.city, j.salaryMin ?? null, j.salaryMax ?? null,
        j.salaryMin != null || j.salaryMax != null ? j.salaryPeriod ?? null : null,
        j.description, j.applyUrl, j.applyEmail, j.contactName, j.contactEmail, opts.uid,
        opts.approved ? "approved" : "pending",
        opts.approved ? new Date() : null,
        opts.approved ? new Date(Date.now() + config.jobLifetimeDays * 864e5) : null]);
    const id = (res as mysql.ResultSetHeader).insertId;
    if (j.skills.length) await c.query("INSERT INTO job_skills (job_id, skill) VALUES ?", [j.skills.map(s => [id, s])]);
    return { id, publicId: pid };
  });
}

/** Replace all editable fields of a job (admin edit). */
export async function updateJob(jobId: number, j: JobInput, uid: string | null = null) {
  return tx(async c => {
    const cid = await companyId(c, j.companyName, j.companyWebsite, uid);
    await c.query(
      `UPDATE jobs SET company_id=?, category=?, title=?, job_type=?, work_mode=?, level=?, city=?, salary_min=?, salary_max=?, salary_period=?,
        description=?, apply_url=?, apply_email=?, contact_name=?, contact_email=? WHERE id=?`,
      [cid, j.category, j.title, j.jobType, j.workMode, j.level, j.city, j.salaryMin ?? null, j.salaryMax ?? null,
        j.salaryMin != null || j.salaryMax != null ? j.salaryPeriod ?? null : null,
        j.description, j.applyUrl, j.applyEmail, j.contactName, j.contactEmail, jobId]);
    await c.query("DELETE FROM job_skills WHERE job_id = ?", [jobId]);
    if (j.skills.length) await c.query("INSERT INTO job_skills (job_id, skill) VALUES ?", [j.skills.map(s => [jobId, s])]);
  });
}

// ---------- Public ----------

// Every live job, for Google (listed in the website's robots.txt). Cached for an hour.
const xmlEsc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
jobsRouter.get("/sitemap-jobs.xml", wrap(async (_req, res) => {
  const rows = await query<{ public_id: string; updated_at: Date }>(`SELECT j.public_id, j.updated_at FROM jobs j WHERE ${LIVE} ORDER BY j.featured DESC, j.approved_at DESC LIMIT 10000`);
  const urls = rows.map(r => `  <url><loc>${xmlEsc(`${SITE}/job.html?id=${r.public_id}`)}</loc><lastmod>${new Date(r.updated_at).toISOString()}</lastmod></url>`);
  res.set("Cache-Control", "public, max-age=3600").type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}${urls.length ? "\n" : ""}</urlset>\n`);
}));

jobsRouter.get("/meta", wrap(async (_req, res) => {
  const [count] = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM jobs j WHERE ${LIVE}`);
  const perCat = await query<{ category: string; n: number }>(`SELECT j.category, COUNT(*) AS n FROM jobs j WHERE ${LIVE} GROUP BY j.category`);
  const counts = new Map(perCat.map(c => [c.category, Number(c.n)]));
  const cats = (await categories()).map(c => ({ slug: c.slug, name: c.name, liveJobs: counts.get(c.slug) ?? 0, suggestedSkills: c.suggestedSkills }));
  const cities = await query<{ city: string }>(`SELECT DISTINCT j.city FROM jobs j WHERE ${LIVE} AND j.city IS NOT NULL ORDER BY j.city LIMIT 50`);
  const top = await query<{ skill: string }>(
    `SELECT s.skill FROM job_skills s JOIN jobs j ON j.id = s.job_id WHERE ${LIVE} GROUP BY s.skill ORDER BY COUNT(*) DESC, s.skill LIMIT 20`);
  res.set("Cache-Control", "public, max-age=60");
  res.json({ liveJobs: Number(count?.n ?? 0), categories: cats, cities: cities.map(c => c.city), skills: top.length ? top.map(t => t.skill) : COMMON_SKILLS.slice(0, 12), suggestedSkills: COMMON_SKILLS });
}));

// Other names for the same city. "Delhi NCR" is a region: it covers several cities.
const CITY_SYNONYMS: string[][] = [["Bengaluru", "Bangalore"], ["Gurugram", "Gurgaon"], ["Mumbai", "Bombay"], ["Kolkata", "Calcutta"], ["Chennai", "Madras"]];
const REGIONS: Record<string, string[]> = { "delhi ncr": ["Delhi", "Noida", "Gurugram", "Gurgaon", "Ghaziabad", "Faridabad"] };
/** The names to look for when filtering by [city]. Matching is "contains", so "Delhi" also finds "New Delhi". */
export function cityNames(city: string): string[] {
  const c = city.trim();
  if (REGIONS[c.toLowerCase()]) return REGIONS[c.toLowerCase()];
  return CITY_SYNONYMS.find(g => g.some(n => n.toLowerCase() === c.toLowerCase())) ?? [c];
}

jobsRouter.get("/jobs", wrap(async (req, res) => {
  const f = jobSearch.parse(req.query);
  const where = [LIVE];
  const params: unknown[] = [];
  if (f.category) { where.push("j.category = ?"); params.push(f.category); }
  if (f.type) { where.push("j.job_type = ?"); params.push(f.type); }
  if (f.mode) { where.push("j.work_mode = ?"); params.push(f.mode); }
  if (f.level) { where.push("j.level = ?"); params.push(f.level); }
  if (f.city) {
    // A city also matches its other names and areas ("Bangalore", "Whitefield, Bengaluru"); "Delhi NCR" covers its cities
    const names = cityNames(f.city);
    where.push("(" + names.map(() => "j.city LIKE ?").join(" OR ") + ")");
    params.push(...names.map(n => "%" + likeEsc(n) + "%"));
  }
  if (f.skill) { where.push("EXISTS (SELECT 1 FROM job_skills s WHERE s.job_id = j.id AND s.skill = ?)"); params.push(f.skill); }
  if (f.q) {
    const ft = ftQuery(f.q), like = "%" + likeEsc(f.q) + "%";
    if (ft && await hasFulltext()) {
      // The LIKEs keep search complete when the full-text index lags behind new rows (it can, briefly, and after an unclean restart)
      where.push("(MATCH(j.title, j.description) AGAINST (? IN BOOLEAN MODE) OR j.title LIKE ? OR j.description LIKE ? OR c.name LIKE ? OR EXISTS (SELECT 1 FROM job_skills s2 WHERE s2.job_id = j.id AND s2.skill LIKE ?))"); params.push(ft, like, like, like, like);
    } else if (ft) {
      // No full-text index (e.g. TiDB): every word must appear in the title, description, company or skills
      for (const w of f.q.toLowerCase().split(/\s+/).filter(x => x.length >= 2).slice(0, 5)) {
        const l = "%" + likeEsc(w) + "%";
        where.push("(j.title LIKE ? OR j.description LIKE ? OR c.name LIKE ? OR EXISTS (SELECT 1 FROM job_skills s2 WHERE s2.job_id = j.id AND s2.skill LIKE ?))"); params.push(l, l, l, l);
      }
    } else { where.push("(j.title LIKE ? OR c.name LIKE ?)"); params.push(like, like); }
  }
  const w = where.join(" AND ");
  const [count] = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM jobs j JOIN companies c ON c.id = j.company_id WHERE ${w}`, params);
  const rows = await query(`${SELECT_JOB} WHERE ${w} ORDER BY j.featured DESC, j.approved_at DESC, j.id DESC LIMIT ? OFFSET ?`,
    [...params, f.pageSize, (f.page - 1) * f.pageSize]);
  const sk = await skillsFor(rows.map(r => r.id));
  res.set("Cache-Control", "public, max-age=30");
  res.json({ total: Number(count?.n ?? 0), page: f.page, pageSize: f.pageSize, items: rows.map(r => jobOut(r, sk.get(r.id))) });
}));

jobsRouter.get("/jobs/:id", wrap(async (req, res) => {
  const [r] = await query(`${SELECT_JOB} WHERE j.public_id = ? AND j.status IN ('approved','filled','expired')`, [String(req.params.id).slice(0, 12)]);
  if (!r) throw new HttpError(404, "This job doesn't exist or is no longer listed.");
  const live = r.status === "approved" && (!r.expires_at || new Date(r.expires_at) > new Date());
  const sk = await skillsFor([r.id]);
  const out = jobOut(r, sk.get(r.id), true);
  out.status = live ? "open" : (r.status === "filled" ? "filled" : "closed");
  if (!live) out.apply = { url: null, email: null };   // don't send people to closed listings
  res.set("Cache-Control", "public, max-age=60");
  res.json(out);
}));

// ---------- Employers ----------

const byUser = (req: any) => req.user?.uid ?? ipKeyGenerator(req.ip ?? "0.0.0.0");
const postLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, skipFailedRequests: true, keyGenerator: byUser,
  handler: (_req, res) => res.status(429).json({ error: "You've posted several jobs in the last hour. Please try again later." }) });
// Counted apart from posting, so fixing a typo never uses up an employer's posts
const editLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false, skipFailedRequests: true, keyGenerator: byUser,
  handler: (_req, res) => res.status(429).json({ error: "You've made many changes in the last hour. Please try again later." }) });

/** The "Last updated" date of public/jobs-terms.html. Change both together (a test checks it). */
export const JOB_TERMS_VERSION = "2026-10-15";
function mustAccept(body: any) {
  if (body?.agree !== true) throw new HttpError(400, "Please accept the Terms and posting rules to continue.");
}
const recordAcceptance = (jobId: number, uid: string) =>
  query("INSERT INTO job_terms_acceptances (job_id, uid, version, accepted_at) VALUES (?, ?, ?, UTC_TIMESTAMP())", [jobId, uid, JOB_TERMS_VERSION]);

const RENEW_WITHIN_DAYS = 7;
const isPast = (d: unknown) => !!d && new Date(d as string) <= new Date();
const info = (r: any): JobInfo => ({ title: r.title, company: r.company_name, publicId: r.public_id });

/** Changes when anything in the job changes: an approval must be for exactly what the admin saw. */
export const formRev = (form: unknown) => createHash("sha256").update(JSON.stringify(form)).digest("hex").slice(0, 16);

/** A job's fields as the forms use them. */
export const jobForm = (r: any, skills: string[]) => ({
  category: r.category, companyName: r.company_name, companyWebsite: r.company_website, title: r.title, jobType: r.job_type, workMode: r.work_mode,
  level: r.level, city: r.city, salaryMin: r.salary_min, salaryMax: r.salary_max, salaryPeriod: r.salary_period,
  description: r.description, skills, applyUrl: r.apply_url, applyEmail: r.apply_email, contactName: r.contact_name, contactEmail: r.contact_email });

/** Waiting (or refused) changes to live jobs, by job id. */
export async function editsFor(ids: number[]) {
  const map = new Map<number, { form: JobInput; status: "pending" | "rejected"; reason: string | null; rev: string; submittedAt: Date }>();
  if (!ids.length) return map;
  for (const r of await query("SELECT job_id, form, status, reject_reason, submitted_at FROM job_edits WHERE job_id IN (?)", [ids])) {
    const form = JSON.parse(r.form);
    map.set(r.job_id, { form, status: r.status, reason: r.reject_reason, rev: formRev(form), submittedAt: r.submitted_at });
  }
  return map;
}

// ---------- Work email ----------

const codeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: byUser,
  handler: (_req, res) => res.status(429).json({ error: "You've asked for several codes. Please try again in an hour." }) });
const tryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: byUser,
  handler: (_req, res) => res.status(429).json({ error: "Too many attempts. Please try again in an hour." }) });
const workEmail = z.string().trim().toLowerCase().email("Enter a valid email address").max(200);

jobsRouter.post("/my/email-code", requireAuth, codeLimiter, wrap(async (req, res) => {
  const { email } = z.object({ email: workEmail }).parse(req.body);
  res.json(await sendCode(req.user!, email));
}));
jobsRouter.post("/my/email-code/check", requireAuth, tryLimiter, wrap(async (req, res) => {
  const { email, code } = z.object({ email: workEmail, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits from the email") }).parse(req.body);
  await checkCode(req.user!, email, code);
  res.json({ verified: true });
}));

jobsRouter.post("/jobs", requireAuth, postLimiter, wrap(async (req, res) => {
  mustAccept(req.body);
  const j = jobInput.parse(req.body);
  await assertCategories([j.category]);
  const u = req.user!;
  await requireVerified(u, j.contactEmail);
  // The same form sent twice (a retry on a slow network) is one job, not two
  const [same] = await query("SELECT j.public_id FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.posted_by_uid = ? AND j.status = 'pending' AND j.title = ? AND c.name = ? AND j.job_type = ? AND j.work_mode = ? AND j.city <=> ? AND j.description = ? AND j.created_at > NOW() - INTERVAL 10 MINUTE LIMIT 1",
    [u.uid, j.title, j.companyName, j.jobType, j.workMode, j.city, j.description]);
  const message = "Thanks! Your job will go live after a quick review, usually within 24 hours.";
  if (same) return void res.status(201).json({ id: same.public_id, status: "pending", message });
  const [{ n }] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM jobs WHERE posted_by_uid = ? AND status = 'pending'", [u.uid]);
  if (Number(n) >= 10) throw new HttpError(429, "You already have 10 jobs waiting for review. Please wait for them to be reviewed.");
  const { id: jobId, publicId: id } = await createJob(j, { uid: u.uid, approved: false });
  await recordAcceptance(jobId, u.uid);
  res.status(201).json({ id, status: "pending", message });
  const about = { title: j.title, company: j.companyName, publicId: id };
  void mailAdmin("new", about, j.contactEmail);
  // Nobody has checked the contact address yet, so this one only goes to the verified address they signed in with
  if (isEmployerJob(u.uid) && u.emailVerified) void mailEmployer("received", u.email, about);
}));

jobsRouter.get("/my/jobs", requireAuth, wrap(async (req, res) => {
  const rows = await query(`${SELECT_JOB} WHERE j.posted_by_uid = ? ORDER BY j.created_at DESC LIMIT 100`, [req.user!.uid]);
  const ids = rows.map(r => r.id);
  const sk = await skillsFor(ids), edits = await editsFor(ids);
  const stats = new Map((ids.length ? await query("SELECT job_id, SUM(views) AS v, SUM(applies) AS a FROM job_stats WHERE job_id IN (?) GROUP BY job_id", [ids]) : []).map(s => [s.job_id, { views: Number(s.v), applies: Number(s.a) }]));
  res.set("Cache-Control", "private, no-store");
  res.json({ items: rows.map(r => {
    if (r.status === "approved" && isPast(r.expires_at)) r.status = "expired";
    const e = r.status === "approved" ? edits.get(r.id) : undefined;
    return { ...jobOut(r, sk.get(r.id)), rejectReason: r.status === "rejected" ? r.reject_reason : null,
      edit: e ? { status: e.status, reason: e.reason } : null, canRenew: canRenew(r), stats: stats.get(r.id) ?? { views: 0, applies: 0 } };
  }) });
}));

const canRenew = (r: any) => r.status === "approved" && !!r.expires_at && !isPast(r.expires_at) && new Date(r.expires_at).getTime() - Date.now() <= RENEW_WITHIN_DAYS * 864e5;

/** The signed-in employer's own job, or 404 (never reveals other people's jobs). */
async function ownJob(uid: string, pid: string) {
  const [r] = await query(`${SELECT_JOB} WHERE j.public_id = ? AND j.posted_by_uid = ?`, [pid.slice(0, 12), uid]);
  if (!r) throw new HttpError(404, "Job not found.");
  if (r.status === "approved" && isPast(r.expires_at)) { r.status = "expired"; r.wasLive = true; }
  return r;
}

// Full details for the edit form (the employer's latest changes, if some are waiting or were refused)
jobsRouter.get("/my/jobs/:id", requireAuth, wrap(async (req, res) => {
  const r = await ownJob(req.user!.uid, String(req.params.id));
  const sk = await skillsFor([r.id]), e = r.status === "approved" ? (await editsFor([r.id])).get(r.id) : undefined;
  res.set("Cache-Control", "private, no-store");
  const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));   // empty fields left out
  res.json({ id: r.public_id, status: r.status, form: clean(e ? e.form : jobForm(r, sk.get(r.id) ?? [])) });
}));

// Edit. Nothing unchecked goes live: a live job stays up as it was while the changes are reviewed.
jobsRouter.put("/my/jobs/:id", requireAuth, editLimiter, wrap(async (req, res) => {
  const r = await ownJob(req.user!.uid, String(req.params.id));
  if (r.status === "filled" || r.status === "expired") throw new HttpError(409, "This job is closed. Press Repost first, then edit it.");
  mustAccept(req.body);
  const j = jobInput.parse(req.body);
  await assertCategories([j.category]);
  await requireVerified(req.user!, j.contactEmail);
  await recordAcceptance(r.id, req.user!.uid);
  if (r.status === "approved") {
    const { agree: _agree, ...form } = j;
    await query("INSERT INTO job_edits (job_id, form, status, submitted_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE form = VALUES(form), status = 'pending', reject_reason = NULL, submitted_at = VALUES(submitted_at)", [r.id, JSON.stringify(form)]);
    res.json({ ok: true, status: "approved", message: "Changes saved. Your job stays live, and the changes appear after a quick review." });
    void mailAdmin("edit", info(r), j.contactEmail);
    return;
  }
  await updateJob(r.id, j, req.user!.uid);
  await query("UPDATE jobs SET status = 'pending', reject_reason = NULL, updated_at = NOW() WHERE id = ?", [r.id]);
  await query("DELETE FROM job_edits WHERE job_id = ?", [r.id]);
  res.json({ ok: true, status: "pending", message: "Changes saved. Your job will be live after a quick review." });
  void mailAdmin("changed", { title: j.title, company: j.companyName, publicId: r.public_id }, j.contactEmail);
}));

// Renew: 30 more days for a live job in its last week. It was already reviewed and hasn't changed.
jobsRouter.post("/my/jobs/:id/renew", requireAuth, editLimiter, wrap(async (req, res) => {
  const r = await ownJob(req.user!.uid, String(req.params.id));
  if (r.status !== "approved") throw new HttpError(409, "This job isn't live. Press Repost instead.");
  if (!canRenew(r)) throw new HttpError(409, `You can renew a job in its last ${RENEW_WITHIN_DAYS} days.`);
  const [{ n }] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM job_reports WHERE job_id = ? AND status = 'open'", [r.id]);
  if (Number(n)) throw new HttpError(409, "We're checking a report about this job. You can renew it after that.");
  // The old date in the condition makes a double tap add 30 days once
  await query("UPDATE jobs SET expires_at = expires_at + INTERVAL ? DAY WHERE id = ? AND status = 'approved' AND expires_at = ?", [Number(config.jobLifetimeDays), r.id, r.expires_at]);
  pingJob(r.public_id, "URL_UPDATED");
  res.json({ ok: true, message: `Renewed for ${config.jobLifetimeDays} more days.` });
}));

// Repost a closed job without filling in the form again. It is reviewed like a new one.
jobsRouter.post("/my/jobs/:id/repost", requireAuth, postLimiter, wrap(async (req, res) => {
  const u = req.user!, r = await ownJob(u.uid, String(req.params.id));
  if (r.status !== "filled" && r.status !== "expired") throw new HttpError(409, "This job is already live or in review.");
  mustAccept(req.body);
  const [{ n }] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM jobs WHERE posted_by_uid = ? AND status = 'pending'", [u.uid]);
  if (Number(n) >= 10) throw new HttpError(429, "You already have 10 jobs waiting for review. Please wait for them to be reviewed.");
  const e = (await editsFor([r.id])).get(r.id);
  if (e?.status === "pending") await updateJob(r.id, e.form, u.uid);   // changes that were still waiting when it closed
  await query("DELETE FROM job_edits WHERE job_id = ?", [r.id]);
  await query("UPDATE jobs SET status = 'pending', reject_reason = NULL, approved_at = NULL, expires_at = NULL, updated_at = NOW() WHERE id = ?", [r.id]);
  await recordAcceptance(r.id, u.uid);
  if (r.wasLive) pingJob(r.public_id, "URL_DELETED");
  res.json({ ok: true, status: "pending", message: "Posted again. It will be live after a quick review, usually within 24 hours." });
  void mailAdmin("repost", info(r), r.contact_email);
}));

// Mark as filled (stops applications, keeps the page as "position filled")
jobsRouter.patch("/my/jobs/:id", requireAuth, wrap(async (req, res) => {
  const r = await ownJob(req.user!.uid, String(req.params.id));
  employerJobPatch.parse(req.body);
  await query("UPDATE jobs SET status = 'filled' WHERE id = ?", [r.id]);
  if (r.status === "approved") pingJob(r.public_id, "URL_DELETED");
  res.json({ ok: true, status: "filled", message: "Marked as filled. Candidates can no longer apply." });
}));

jobsRouter.delete("/my/jobs/:id", requireAuth, wrap(async (req, res) => {
  const r = await ownJob(req.user!.uid, String(req.params.id));
  await query("DELETE FROM jobs WHERE id = ?", [r.id]);
  if (r.status === "approved") pingJob(r.public_id, "URL_DELETED");
  res.json({ ok: true, message: "Job deleted." });
}));

// ---------- View and apply counts ----------

const eventLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, handler: (_req, res) => res.status(204).end() });
jobsRouter.post("/jobs/:id/event", eventLimiter, optionalAuth, wrap(async (req, res) => {
  const { kind } = z.object({ kind: z.enum(["view", "apply"]) }).parse(req.body);
  const [job] = await query(`SELECT j.id, j.posted_by_uid FROM jobs j WHERE j.public_id = ? AND ${LIVE}`, [String(req.params.id).slice(0, 12)]);
  const uid = req.user?.uid;
  // The employer's own visits and the admin's don't count
  if (job && !(uid && (uid === job.posted_by_uid || config.adminUids.includes(uid)))) {
    const col = kind === "view" ? "views" : "applies";
    await query(`INSERT INTO job_stats (job_id, day, ${col}) VALUES (?, UTC_DATE(), 1) ON DUPLICATE KEY UPDATE ${col} = ${col} + 1`, [job.id]);
  }
  res.status(204).end();
}));

// ---------- Reports ----------

const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many reports. Please try again later." }) });
const AUTO_HIDE_AFTER = 3;   // distinct reports that send a job back to review

jobsRouter.post("/jobs/:id/report", reportLimiter, wrap(async (req, res) => {
  const body = reportInput.parse(req.body);
  const [job] = await query(`${SELECT_JOB} WHERE j.public_id = ? AND j.status = 'approved'`, [String(req.params.id).slice(0, 12)]);
  if (!job) throw new HttpError(404, "Job not found.");
  await query("INSERT IGNORE INTO job_reports (job_id, reason, details, reporter_uid, reporter_hash) VALUES (?,?,?,?,?)",
    [job.id, body.reason, body.details, (req as any).user?.uid ?? null, hashIp(req.ip ?? "unknown")]);
  const [{ n }] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM job_reports WHERE job_id = ? AND status = 'open'", [job.id]);
  if (Number(n) >= AUTO_HIDE_AFTER) {
    const hidden = await exec("UPDATE jobs SET status = 'pending' WHERE id = ? AND status = 'approved'", [job.id]);
    if (hidden.affectedRows) { pingJob(job.public_id, "URL_DELETED"); void mailAdmin("reported", info(job)); }
  }
  res.status(201).json({ ok: true, message: "Thanks for letting us know. We'll review this job." });
}));
