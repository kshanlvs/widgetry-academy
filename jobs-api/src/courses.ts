// The course catalog (table `courses`). Everything that used to keep its own hard-coded list of courses
// (batches, certificates, demo bookings, feedback, enrolments) asks here instead, so a new course
// added in Admin works everywhere without a code change.
import { query } from "./db.js";
import { HttpError } from "./errors.js";

export type CourseKind = "flagship" | "workshop" | "listing";
export type CourseStatus = "open" | "soon" | "hidden";

export interface Course {
  id: number;
  key: string;           // stored on batches, enrolments, certificates, demo bookings
  slug: string;          // page name; links to workshops.slug for a short course
  kind: CourseKind;
  title: string;
  shortTitle: string;
  certificateTitle: string;
  tagline: string | null;
  outcome: string | null;
  metaLine: string | null;
  badge: string | null;
  priceNote: string | null;
  tags: string[];
  syllabus: { t: string; d: string }[];
  faq: { q: string; a: string }[];
  mentorName: string | null;
  mentorLine: string | null;
  mentorPhoto: string | null;
  ctaLabel: string | null;
  brochure: string | null;
  status: CourseStatus;
  showOnSite: boolean;
  sortOrder: number;
  runsBatches: boolean;
  sessionCount: number;
  sessionMin: number;
  defaultDays: string[];
  defaultStartTime: string;
  autoAssign: boolean;
}

/** The names these courses were issued under before the catalog existed. Used only if a course row is missing. */
export const LEGACY_LABEL: Record<string, string> = {
  "flutter-10-days": "Flutter in 10 Days",
  "bloc-crash-course": "Bloc Crash Course",
  "flutter-clean-architecture": "Flutter, Bloc & Clean Architecture",
};

function parseJson<T>(v: unknown, fallback: T): T {
  if (v == null || v === "") return fallback;
  if (typeof v !== "string") return v as T;
  try { const x = JSON.parse(v); return x ?? fallback; } catch { return fallback; }
}
const list = <T>(v: unknown): T[] => { const x = parseJson<unknown>(v, []); return Array.isArray(x) ? (x as T[]) : []; };

export function courseOut(r: any): Course {
  return {
    id: Number(r.id), key: r.course_key, slug: r.slug, kind: r.kind,
    title: r.title, shortTitle: r.short_title, certificateTitle: r.certificate_title,
    tagline: r.tagline ?? null, outcome: r.outcome ?? null, metaLine: r.meta_line ?? null, badge: r.badge ?? null, priceNote: r.price_note ?? null,
    tags: list<string>(r.tags), syllabus: list<{ t: string; d: string }>(r.syllabus), faq: list<{ q: string; a: string }>(r.faq),
    mentorName: r.mentor_name ?? null, mentorLine: r.mentor_line ?? null, mentorPhoto: r.mentor_photo ?? null,
    ctaLabel: r.cta_label ?? null, brochure: r.brochure ?? null,
    status: r.status, showOnSite: !!r.show_on_site, sortOrder: Number(r.sort_order),
    runsBatches: !!r.runs_batches, sessionCount: Number(r.session_count), sessionMin: Number(r.session_min),
    defaultDays: String(r.default_days || "").split(",").map((s: string) => s.trim()).filter(Boolean),
    defaultStartTime: r.default_start_time, autoAssign: !!r.auto_assign,
  };
}

export async function listCourses(): Promise<Course[]> {
  return (await query<any>("SELECT * FROM courses ORDER BY sort_order, id")).map(courseOut);
}
export async function courseByKey(key: string): Promise<Course | null> {
  const [r] = await query<any>("SELECT * FROM courses WHERE course_key = ?", [String(key).slice(0, 40)]);
  return r ? courseOut(r) : null;
}
export async function courseBySlug(slug: string): Promise<Course | null> {
  const [r] = await query<any>("SELECT * FROM courses WHERE slug = ?", [String(slug).slice(0, 60)]);
  return r ? courseOut(r) : null;
}

/** The short name of a course for lists and emails; falls back to the old names, then to the key itself. */
export async function courseLabel(key: string): Promise<string> {
  return (await courseByKey(key))?.shortTitle || LEGACY_LABEL[key] || key;
}
export async function courseLabels(): Promise<Record<string, string>> {
  const out: Record<string, string> = { ...LEGACY_LABEL };
  for (const c of await listCourses()) out[c.key] = c.shortTitle;
  return out;
}
/** The heading printed on a certificate. */
export async function certificateTitle(key: string): Promise<string> {
  return (await courseByKey(key))?.certificateTitle || LEGACY_LABEL[key] || key;
}

/** Throws "Choose a course" unless `key` is a course in the catalog. batches: it must also run in batches. */
export async function assertCourseKey(key: unknown, opts: { batches?: boolean; extra?: readonly string[] } = {}): Promise<string> {
  const k = typeof key === "string" ? key.trim() : "";
  if (k && opts.extra?.includes(k)) return k;
  const c = k ? await courseByKey(k) : null;
  if (!c) throw new HttpError(400, "Choose a course");
  if (opts.batches && !c.runsBatches) throw new HttpError(400, "This course doesn't run in batches.");
  return c.key;
}

/** The batch course key for a short course page (e.g. "bloc-crash-course"), or null when it doesn't run in batches. */
export async function batchKeyForSlug(slug: string): Promise<string | null> {
  const c = await courseBySlug(slug);
  return c && c.runsBatches ? c.key : null;
}
