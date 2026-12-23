// The course catalog API.
//   Public: GET /courses and GET /courses/:slug feed the homepage cards and every course page.
//   Admin:  GET/POST /admin/courses, PUT /admin/courses/:id add a course or edit its content.
// A short course's price, seats and dates still live in its payment record (workshops), edited in Admin → Short courses;
// the catalog adds everything that describes it and how it runs in batches.
import { Router } from "express";
import { z } from "zod";
import { query, tx } from "../db.js";
import { wrap, HttpError } from "../errors.js";
import { SITE } from "../notify.js";
import { coursePrice } from "../payments.js";
import { DAY_KEYS } from "../batchTime.js";
import { courseBySlug, courseOut, listCourses, type Course } from "../courses.js";
import { liveWorkshop } from "./workshops.js";

/**
 * Every course page is /<slug>.html. The three original courses have their own files; Firebase Hosting serves the
 * shared course page (public/course.html) for any other address ending in -course.html (see firebase.json).
 * The Android app opens the same "<slug>-course" names inside the app, which is why new link names must end in -course.
 */
const pagePath = (slug: string) => `/${slug}.html`;
const assetUrl = (b: string | null) => (!b ? null : /^https:\/\//i.test(b) ? b : `${SITE}/${b.replace(/^\/+/, "")}`);

async function publicOut(c: Course, withDetail: boolean) {
  const live = c.kind === "workshop" ? await liveWorkshop(c.slug) : null;
  // How the "enrol" button behaves: open, coming soon (no dates yet), or closed
  const enrolment = c.kind === "flagship" ? (c.status === "open" ? "open" : "soon")
    : c.kind === "workshop" ? (live ? (live.enrolment === "open" ? "open" : live.enrolment === "draft" ? "soon" : "closed") : "soon")
    : "soon";
  return {
    key: c.key, slug: c.slug, kind: c.kind, title: c.title, shortTitle: c.shortTitle,
    tagline: c.tagline, outcome: c.outcome, metaLine: c.metaLine, badge: c.badge, priceNote: c.priceNote, tags: c.tags,
    mentor: c.mentorName ? { name: c.mentorName, line: c.mentorLine, photo: assetUrl(c.mentorPhoto) } : null,
    ctaLabel: c.ctaLabel, brochureUrl: assetUrl(live?.brochureUrl ?? c.brochure), pagePath: pagePath(c.slug),
    enrolment, runsBatches: c.runsBatches, sessions: c.sessionCount, sessionMinutes: c.sessionMin,
    price: c.kind === "flagship" ? coursePrice("regular") : live?.price ?? null,
    live: live ? { price: live.price, earlyPrice: live.earlyPrice, earlySeatsLeft: live.earlySeatsLeft, earlyUntil: live.earlyUntil,
      seatsLeft: live.seatsLeft, startsAt: live.startsAt, schedule: live.schedule, durationMin: live.durationMin } : null,
    ...(withDetail ? { syllabus: c.syllabus, faq: c.faq } : {}),
  };
}

export const coursesRouter = Router();

coursesRouter.get("/courses", wrap(async (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  const items = [];
  for (const c of await listCourses()) {
    if (c.status === "hidden") continue;
    // onSite false: open to people with the link, but not listed on the homepage
    items.push({ ...(await publicOut(c, false)), onSite: c.showOnSite });
  }
  res.json({ items });
}));

coursesRouter.get("/courses/:slug", wrap(async (req, res) => {
  const c = await courseBySlug(String(req.params.slug));
  if (!c || c.status === "hidden") throw new HttpError(404, "This course doesn't exist.");
  res.set("Cache-Control", "public, max-age=60");
  res.json({ course: await publicOut(c, true) });
}));

// ---------- Admin ----------

const slugRe = /^[a-z0-9][a-z0-9-]{1,31}-course$/;   // 40 characters at most: it is also the course key stored on batches and certificates
const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform(v => (v ? v : null));
const brochure = opt(300).refine(v => !v || /^([\w./-]+\.pdf|https:\/\/\S+)$/i.test(v), "The brochure must be a PDF path like brochures/my-course.pdf, or an https:// link");
const photo = opt(300).refine(v => !v || /^([\w./-]+\.(jpg|jpeg|png|webp|svg)|https:\/\/\S+)$/i.test(v), "The photo must be an image path or an https:// link");

const content = z.object({
  title: z.string().trim().min(3, "Enter the course title").max(140),
  shortTitle: z.string().trim().min(2).max(80).optional(),
  certificateTitle: z.string().trim().min(2).max(160).optional(),
  tagline: opt(300), outcome: opt(400), metaLine: opt(200), badge: opt(60), priceNote: opt(120),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  syllabus: z.array(z.object({ t: z.string().trim().min(1).max(120), d: z.string().trim().max(300).default("") })).max(40).default([]),
  faq: z.array(z.object({ q: z.string().trim().min(1).max(200), a: z.string().trim().min(1).max(1200) })).max(30).default([]),
  mentorName: opt(120), mentorLine: opt(200), mentorPhoto: photo,
  ctaLabel: opt(60), brochure,
  status: z.enum(["open", "soon", "hidden"]).default("open"),
  showOnSite: z.coerce.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10000).default(100),
  runsBatches: z.coerce.boolean().default(true),
  sessionCount: z.coerce.number().int().min(1).max(30).default(10),
  sessionMin: z.coerce.number().int().min(30).max(360).default(120),
  defaultDays: z.array(z.enum(DAY_KEYS)).min(1).max(7).default(["sat", "sun"]),
  defaultStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 10:00").default("10:00"),
  autoAssign: z.coerce.boolean().default(true),
});

const updateBody = content.extend({
  // Turns a "coming soon" card into a course people can pay for
  sell: z.coerce.boolean().default(false),
  price: z.coerce.number().int().min(1).max(500000).optional(),
  seats: z.coerce.number().int().min(1).max(10000).default(30),
  durationMin: z.coerce.number().int().min(30).max(5000).optional(),
});

const createBody = content.extend({
  slug: z.string().trim().regex(slugRe, "Use lowercase letters, numbers and dashes, ending in -course (39 characters at most), e.g. riverpod-crash-course"),
  kind: z.enum(["workshop", "listing"]).default("workshop"),
  // Payment record for a short course (can be changed later in Short courses)
  price: z.coerce.number().int().min(1).max(500000).optional(),
  seats: z.coerce.number().int().min(1).max(10000).default(30),
  durationMin: z.coerce.number().int().min(30).max(5000).optional(),
});

const columns = (b: z.infer<typeof content>) => ({
  title: b.title, short_title: b.shortTitle ?? b.title.slice(0, 80), certificate_title: b.certificateTitle ?? b.title,
  tagline: b.tagline, outcome: b.outcome, meta_line: b.metaLine, badge: b.badge, price_note: b.priceNote,
  tags: JSON.stringify(b.tags), syllabus: JSON.stringify(b.syllabus), faq: JSON.stringify(b.faq),
  mentor_name: b.mentorName, mentor_line: b.mentorLine, mentor_photo: b.mentorPhoto, cta_label: b.ctaLabel, brochure: b.brochure,
  status: b.status, show_on_site: b.showOnSite ? 1 : 0, sort_order: b.sortOrder, runs_batches: b.runsBatches ? 1 : 0,
  session_count: b.sessionCount, session_min: b.sessionMin, default_days: b.defaultDays.join(","), default_start_time: b.defaultStartTime,
  auto_assign: b.autoAssign ? 1 : 0,
});

export const coursesAdminRouter = Router();

coursesAdminRouter.get("/courses", wrap(async (_req, res) => {
  const [courses, enrolled, waiting, batches] = await Promise.all([
    listCourses(),
    query<any>("SELECT course, COUNT(*) AS n FROM course_enrollments WHERE status IN ('paid','part-paid') GROUP BY course"),
    query<any>("SELECT course, COUNT(*) AS n FROM course_enrollments WHERE status = 'paid' AND batch_id IS NULL GROUP BY course"),
    query<any>("SELECT course, COUNT(*) AS n FROM batches WHERE status = 'active' GROUP BY course"),
  ]);
  const by = (rows: any[], k: string) => Number(rows.find(r => r.course === k)?.n ?? 0);
  const items = [];
  for (const c of courses) {
    const [w] = c.kind === "workshop" ? await query<any>("SELECT id FROM workshops WHERE slug = ?", [c.slug]) : [];
    items.push({ ...c, workshopId: w ? Number(w.id) : null, pagePath: pagePath(c.slug),
      enrolled: by(enrolled, c.key), waiting: by(waiting, c.key), activeBatches: by(batches, c.key) });
  }
  res.json({ items });
}));

/** The payment record of a short course starts as a draft: enrolment opens once the dates are set. */
const insertWorkshop = (c: { execute: (sql: string, p: any[]) => Promise<any> }, slug: string, title: string, durationMin: number, price: number, seats: number) =>
  c.execute("INSERT INTO workshops (slug, title, duration_min, price, seats, status) VALUES (?, ?, ?, ?, ?, 'draft')",
    [slug, title, durationMin, Math.round(price * 100), seats]);

coursesAdminRouter.post("/courses", wrap(async (req, res) => {
  const b = createBody.parse(req.body ?? {});
  if (b.kind === "workshop" && !b.price) throw new HttpError(400, "Enter the course fee.");
  if ((await courseBySlug(b.slug)) || (await query("SELECT id FROM courses WHERE course_key = ?", [b.slug])).length) throw new HttpError(409, "A course with this link name already exists.");
  if ((await query("SELECT id FROM workshops WHERE slug = ?", [b.slug])).length) throw new HttpError(409, "A short course with this link name already exists.");
  const cols = columns(b);
  let workshopId: number | null = null;
  const id = await tx(async c => {
    const names = Object.keys(cols);
    const [r] = await c.execute(
      `INSERT INTO courses (course_key, slug, kind, ${names.join(", ")}) VALUES (?, ?, ?, ${names.map(() => "?").join(", ")})`,
      [b.slug, b.slug, b.kind, ...Object.values(cols)]);
    if (b.kind === "workshop") {
      const [w] = await insertWorkshop(c as any, b.slug, b.title, b.durationMin ?? b.sessionCount * b.sessionMin, b.price!, b.seats);
      workshopId = Number((w as any).insertId);
    }
    return Number((r as any).insertId);
  });
  res.status(201).json({ ok: true, id, workshopId, slug: b.slug, pagePath: pagePath(b.slug) });
}));

coursesAdminRouter.put("/courses/:id", wrap(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const [row] = await query<any>("SELECT * FROM courses WHERE id = ?", [id]);
  if (!row) throw new HttpError(404, "Course not found.");
  const b = updateBody.parse(req.body ?? {});
  const cols = columns(b);
  let workshopId: number | null = null;
  await tx(async c => {
    await c.execute(`UPDATE courses SET ${Object.keys(cols).map(k => `${k} = ?`).join(", ")} WHERE id = ?`, [...Object.values(cols), id]);
    // A "coming soon" card becomes a course people can pay for once it has a fee
    if (row.kind === "listing" && b.sell) {
      if (!b.price) throw new HttpError(400, "Enter the course fee.");
      const [have] = await c.execute("SELECT id FROM workshops WHERE slug = ?", [row.slug]) as any;
      if (have.length) workshopId = Number(have[0].id);
      else workshopId = Number(((await insertWorkshop(c as any, row.slug, b.title, b.durationMin ?? b.sessionCount * b.sessionMin, b.price, b.seats))[0] as any).insertId);
      await c.execute("UPDATE courses SET kind = 'workshop' WHERE id = ?", [id]);
    }
    // The payment record carries the same title
    else if (row.kind === "workshop") await c.execute("UPDATE workshops SET title = ? WHERE slug = ?", [b.title, row.slug]);
  });
  res.json({ ok: true, workshopId, course: courseOut((await query<any>("SELECT * FROM courses WHERE id = ?", [id]))[0]) });
}));
