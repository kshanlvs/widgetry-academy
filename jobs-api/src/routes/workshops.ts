// Short live courses ("workshops") such as the Bloc crash course. Each has its own price, seats and
// dates, set by the admin. Paid on the website through Razorpay Checkout:
//   POST /workshops/:slug/enroll → Razorpay order → Checkout → POST /workshops/verify
// The Razorpay webhook and a recovery check (when the student opens the page again) also confirm payments.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { exec, query } from "../db.js";
import { wrap, HttpError } from "../errors.js";
import { requireAuth } from "../auth.js";
import { gateway, paymentsEnabled, razorpayConfig, validPaymentSignature } from "../payments.js";
import { notifyUser, SITE } from "../notify.js";
import { batchKeyForSlug } from "../courses.js";
import { enrolPaidStudent, markEnrollmentRefunded } from "../enrollments.js";
import { INDIA_STATES, playAccountId, playApi, playConfig, reportExternalWorkshop, workshopPlayProduct, workshopProductPrice } from "../play.js";

const HOLD_MINUTES = 15;   // an unpaid enrolment keeps a seat this long
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
const rupees = (paise: number | null) => (paise == null ? null : Math.round(Number(paise) / 100));

async function bySlug(slug: string) {
  const [w] = await query<any>("SELECT * FROM workshops WHERE slug = ?", [String(slug).slice(0, 60)]);
  if (!w) throw new HttpError(404, "This course doesn't exist.");
  return w;
}

/** Seats taken (paid, plus unpaid ones still within their hold) and early-bird seats sold. */
async function seatInfo(w: any) {
  const [r] = await query<{ taken: number; early: number }>(
    `SELECT SUM(status = 'confirmed' OR (status = 'created' AND created_at > ?)) AS taken,
            SUM(status = 'confirmed' AND early = 1) AS early
     FROM workshop_enrollments WHERE workshop_id = ?`, [minutesAgo(HOLD_MINUTES), w.id]);
  const taken = Number(r?.taken ?? 0), early = Number(r?.early ?? 0);
  return { taken, seatsLeft: Math.max(0, Number(w.seats) - taken), earlySold: early };
}

function earlyActive(w: any, earlySold: number) {
  if (w.early_price == null) return false;
  if (w.early_until && new Date(w.early_until) <= new Date()) return false;
  if (w.early_seats != null && earlySold >= Number(w.early_seats)) return false;
  return true;
}

/** The syllabus PDF as a full link: a path on the website, or an https link as is. */
const brochureUrl = (b: string | null | undefined) => (!b ? null : /^https:\/\//i.test(b) ? b : `${SITE}/${b.replace(/^\/+/, "")}`);

const workshopOut = (w: any, s: { seatsLeft: number; earlySold: number }) => {
  const early = earlyActive(w, s.earlySold);
  return {
    slug: w.slug, title: w.title, status: w.status,
    startsAt: w.starts_at ? new Date(w.starts_at).toISOString() : null,
    schedule: w.schedule ?? null, durationMin: Number(w.duration_min),
    price: rupees(w.price), earlyPrice: early ? rupees(w.early_price) : null,
    earlySeatsLeft: early && w.early_seats != null ? Math.max(0, Number(w.early_seats) - s.earlySold) : null,
    earlyUntil: early && w.early_until ? new Date(w.early_until).toISOString() : null,
    seatsLeft: s.seatsLeft,
    brochureUrl: brochureUrl(w.brochure),
  };
};

/** Live price, seats and dates of a short course (as shown to students), or null if the slug has no payment record. */
export async function liveWorkshop(slug: string) {
  const [w] = await query<any>("SELECT * FROM workshops WHERE slug = ?", [String(slug).slice(0, 60)]);
  return w ? { ...workshopOut(w, await seatInfo(w)), enrolment: w.status as string } : null;
}

// ---------- Confirming a payment (idempotent) ----------
export async function fulfilWorkshop(orderId: string, paymentId: string, method?: string): Promise<{ status: string; first: boolean } | null> {
  const [e] = await query<any>("SELECT e.*, w.title, w.schedule, w.slug FROM workshop_enrollments e JOIN workshops w ON w.id = e.workshop_id WHERE e.order_id = ?", [orderId]);
  if (!e) return null;
  // A late payment for an enrolment we'd already let go is still honoured: the student paid
  const r = await exec("UPDATE workshop_enrollments SET status = 'confirmed', payment_id = ?, method = ?, paid_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('created','cancelled') AND paid_at IS NULL",
    [paymentId, method ?? null, e.id]);
  if (r.affectedRows === 0) return { status: e.status, first: false };
  // Any other unpaid attempts by the same person for this course are no longer needed
  await exec("UPDATE workshop_enrollments SET status = 'cancelled' WHERE workshop_id = ? AND uid = ? AND status = 'created' AND id <> ?", [e.workshop_id, e.uid, e.id]);
  if (e.ext_token) void reportExternalWorkshop(orderId).catch(x => console.warn(`[play] report ${orderId} failed: ${x?.message}`));
  // A course that runs in batches: record the student and place them in a batch with room (never fails the payment)
  const batchKey = await batchKeyForSlug(e.slug).catch(() => null);
  if (batchKey) await enrolPaidStudent({ uid: e.uid, course: batchKey, name: e.name ?? undefined, email: e.email ?? undefined, phone: e.phone ?? undefined, status: "paid", amountPaid: rupees(e.amount) ?? 0 });
  void notifyUser(e.uid, { title: "You're enrolled 🎉", body: `${e.title}${e.schedule ? " · " + e.schedule : ""}. The joining link will be on the course page.`, data: { type: "workshop", slug: e.slug } });
  return { status: "confirmed", first: true };
}

/** Confirms this person's recent unpaid enrolments that Razorpay says were actually paid. */
export async function reconcileWorkshops(uid: string): Promise<void> {
  if (!paymentsEnabled()) return;
  try {
    const rows = await query<{ order_id: string; amount: number }>(
      "SELECT order_id, amount FROM workshop_enrollments WHERE uid = ? AND status IN ('created','cancelled') AND paid_at IS NULL AND order_id IS NOT NULL AND created_at > ? ORDER BY created_at DESC LIMIT 3",
      [uid, minutesAgo(3 * 24 * 60)]);
    for (const r of rows) {
      const paid = (await gateway().orderPayments(r.order_id)).find(p => p.status === "captured" && p.amount === r.amount);
      if (paid) await fulfilWorkshop(r.order_id, paid.id, paid.method);
    }
  } catch (e: any) { console.warn(`[workshops] reconcile ${uid} failed: ${e?.message}`); }
}

export const workshopsRouter = Router();

/** Short courses to show in the app: open ones first, then ones with dates coming soon. */
workshopsRouter.get("/workshops", wrap(async (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.json({ items: await publicWorkshops() });
}));

/** Open short courses, then ones with dates coming soon, as shown to students (also used by the AI tutor). */
export async function publicWorkshops() {
  const rows = await query<any>("SELECT * FROM workshops WHERE status IN ('open','draft') ORDER BY (status = 'open') DESC, COALESCE(starts_at, '2999-01-01'), id");
  const items = [];
  for (const w of rows) items.push(workshopOut(w, await seatInfo(w)));
  return items;
}

/** Course details for the course page. Signed in: also your enrolment, and the joining link once paid. */
workshopsRouter.get("/workshops/:slug", wrap(async (req, res) => {
  const w = await bySlug(String(req.params.slug));
  let mine: unknown = null;
  if (req.user) {
    await reconcileWorkshops(req.user.uid);
    const [e] = await query<any>("SELECT * FROM workshop_enrollments WHERE workshop_id = ? AND uid = ? AND status IN ('confirmed','refunded') ORDER BY id DESC LIMIT 1", [w.id, req.user.uid]);
    if (e) mine = { status: e.status, amount: rupees(e.amount), paidAt: e.paid_at ? new Date(e.paid_at).toISOString() : null, paymentId: e.payment_id,
      meetingLink: e.status === "confirmed" ? w.meeting_link ?? null : null };
  }
  const out = workshopOut(w, await seatInfo(w));
  res.set("Cache-Control", "private, no-store");
  res.json({
    workshop: out, mine, paymentsOpen: paymentsEnabled(),
    // Android app: Google's choice screen (Google Play or Razorpay), as for the main course
    android: req.user ? { billing: playConfig().androidBilling, accountId: playAccountId(req.user.uid), states: INDIA_STATES,
      playProductId: workshopPlayProduct(out.earlyPrice ?? out.price ?? 0) } : null,
  });
}));

const enrollLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many attempts. Please try again in a while." }) });

const enrollBody = z.object({
  name: z.string().trim().min(2, "Please enter your full name").max(99),
  phone: z.string().trim().transform(v => v.replace(/[\s()-]/g, "")).transform(v => (/^[6-9]\d{9}$/.test(v) ? "+91" + v : /^91[6-9]\d{9}$/.test(v) ? "+" + v : v))
    .refine(v => /^\+[1-9]\d{9,14}$/.test(v), "Enter your WhatsApp number, e.g. 98765 43210"),
  // Android app: "play" holds a seat before Google's purchase screen; "razorpay" (default) creates a Razorpay order
  mode: z.enum(["razorpay", "play"]).default("razorpay"),
  // Set when the student picked Razorpay on Google Play's choice screen
  externalTransactionToken: z.string().trim().min(10).max(4000).optional(),
  state: z.enum(INDIA_STATES).optional(),
}).refine(b => !b.externalTransactionToken || b.state, { path: ["state"], message: "Choose your state" });

workshopsRouter.post("/workshops/:slug/enroll", requireAuth, enrollLimit, wrap(async (req, res) => {
  if (!paymentsEnabled()) throw new HttpError(503, "Online payment opens soon. Message us on WhatsApp to enrol meanwhile.");
  const b = enrollBody.parse(req.body);
  const u = req.user!;
  const w = await bySlug(String(req.params.slug));
  if (w.status !== "open") throw new HttpError(409, w.status === "draft" ? "Enrolment opens once the dates are announced." : "Enrolment for this course is closed.");
  if (w.starts_at && new Date(w.starts_at) <= new Date()) throw new HttpError(409, "This batch has already started.");
  await reconcileWorkshops(u.uid);
  const [done] = await query("SELECT id FROM workshop_enrollments WHERE workshop_id = ? AND uid = ? AND status = 'confirmed'", [w.id, u.uid]);
  if (done) throw new HttpError(409, "You're already enrolled in this course.");
  // Starting again releases your earlier unpaid seat
  await exec("UPDATE workshop_enrollments SET status = 'cancelled' WHERE workshop_id = ? AND uid = ? AND status = 'created'", [w.id, u.uid]);
  const s = await seatInfo(w);
  if (s.seatsLeft <= 0) throw new HttpError(409, "All seats are taken. Message us on WhatsApp to join the waiting list.");
  const early = earlyActive(w, s.earlySold);
  const amount = Number(early ? w.early_price : w.price);
  if (b.mode === "play") {
    // Google Play: hold the seat now; /workshops/play/verify confirms it after Google's purchase screen
    const productId = workshopPlayProduct(amount / 100);
    if (playConfig().androidBilling !== "user_choice" || !productId) throw new HttpError(409, "Google Play isn't available for this price. Please pay with Razorpay.");
    const ins = await exec("INSERT INTO workshop_enrollments (workshop_id, uid, email, name, phone, amount, early, channel) VALUES (?,?,?,?,?,?,?,'google_play')",
      [w.id, u.uid, u.email, b.name, b.phone, amount, early ? 1 : 0]);
    return res.status(201).json({ enrollmentId: Number(ins.insertId), productId, amount });
  }
  const ins = await exec("INSERT INTO workshop_enrollments (workshop_id, uid, email, name, phone, amount, early, ext_token, tax_state) VALUES (?,?,?,?,?,?,?,?,?)",
    [w.id, u.uid, u.email, b.name, b.phone, amount, early ? 1 : 0, b.externalTransactionToken ?? null, b.state ?? null]);
  const id = Number(ins.insertId);
  let order;
  try {
    order = await gateway().createOrder({ amount, receipt: `ws_${id}`, notes: { uid: u.uid, enrollment: String(id), type: "workshop", course: w.slug } });
  } catch (e) {
    await exec("UPDATE workshop_enrollments SET status = 'cancelled' WHERE id = ?", [id]);
    throw e;
  }
  await exec("UPDATE workshop_enrollments SET order_id = ? WHERE id = ?", [order.id, id]);
  res.status(201).json({
    orderId: order.id, amount: order.amount, currency: order.currency || "INR", keyId: razorpayConfig().keyId,
    name: "Widgetry Academy", description: w.title, prefill: { name: b.name, email: u.email ?? "", contact: b.phone },
  });
}));

const verifyBody = z.object({
  orderId: z.string().trim().regex(/^order_[A-Za-z0-9]+$/),
  paymentId: z.string().trim().regex(/^pay_[A-Za-z0-9]+$/),
  signature: z.string().trim().regex(/^[a-f0-9]{64}$/),
});

workshopsRouter.post("/workshops/verify", requireAuth, wrap(async (req, res) => {
  const { orderId, paymentId, signature } = verifyBody.parse(req.body);
  const [e] = await query<any>("SELECT uid, amount FROM workshop_enrollments WHERE order_id = ?", [orderId]);
  if (!e || e.uid !== req.user!.uid) throw new HttpError(404, "We couldn't find this enrolment.");
  if (!validPaymentSignature(orderId, paymentId, signature)) throw new HttpError(400, "We couldn't confirm this payment. If money was taken, it will be confirmed automatically within a few minutes.");
  const pay = await gateway().fetchPayment(paymentId);
  if (pay.order_id !== orderId || pay.amount !== e.amount || !["captured", "authorized"].includes(pay.status))
    throw new HttpError(400, "This payment hasn't completed yet. If money was taken, it will be confirmed automatically within a few minutes.");
  const r = await fulfilWorkshop(orderId, paymentId, pay.method);
  res.json({ ok: true, status: r?.status ?? "confirmed" });
}));

/** Lets go of your unpaid seat (closed Google's purchase screen or the payment sheet). */
workshopsRouter.post("/workshops/:slug/release", requireAuth, wrap(async (req, res) => {
  const w = await bySlug(String(req.params.slug));
  await exec("UPDATE workshop_enrollments SET status = 'cancelled' WHERE workshop_id = ? AND uid = ? AND status = 'created'", [w.id, req.user!.uid]);
  res.json({ ok: true });
}));

const playBody = z.object({
  productId: z.string().trim().regex(/^short_course_\d+$/, "Unknown product."),
  purchaseToken: z.string().trim().min(10).max(500),
});

/**
 * Paid with Google Play in the app. Matched to the seat this person held for that price, checked with
 * Google, then consumed. A purchase we can't match is left unconsumed, so Google refunds it after 3 days.
 */
workshopsRouter.post("/workshops/play/verify", requireAuth, wrap(async (req, res) => {
  const { productId, purchaseToken } = playBody.parse(req.body);
  const uid = req.user!.uid;
  const rupeesPaid = workshopProductPrice(productId)!;
  const p = await playApi().getPurchase(productId, purchaseToken);
  if (p.obfuscatedExternalAccountId && p.obfuscatedExternalAccountId !== playAccountId(uid)) throw new HttpError(403, "This purchase belongs to another account.");
  if (p.purchaseState === 2) return res.status(202).json({ ok: true, status: "pending" });
  if (p.purchaseState !== 0 || !p.orderId) throw new HttpError(400, "This purchase was not completed.");
  const orderId = p.orderId.slice(0, 64);
  const consume = () => (p.consumptionState === 1 ? Promise.resolve() : playApi().consume(productId, purchaseToken).catch(e => console.warn(`[play] consume ${orderId} failed: ${e?.message}`)));

  const [done] = await query<any>("SELECT uid, status FROM workshop_enrollments WHERE order_id = ?", [orderId]);
  if (done) {
    if (done.uid !== uid) throw new HttpError(403, "This purchase belongs to another account.");
    await consume();
    return res.json({ ok: true, status: done.status });
  }
  const [e] = await query<any>(
    `SELECT * FROM workshop_enrollments WHERE uid = ? AND channel = 'google_play' AND paid_at IS NULL AND amount = ? AND status IN ('created','cancelled') AND created_at > ?
     ORDER BY id DESC LIMIT 1`, [uid, rupeesPaid * 100, minutesAgo(3 * 24 * 60)]);
  const [already] = e ? await query("SELECT id FROM workshop_enrollments WHERE workshop_id = ? AND uid = ? AND status = 'confirmed'", [e.workshop_id, uid]) : [];
  if (!e || already) {
    console.warn(`[play] ${uid} bought ${productId} (${orderId}) with no seat to match; left for Google to refund`);
    throw new HttpError(409, "We couldn't match this payment to a seat, so Google refunds it to you automatically within 3 days.");
  }
  await exec("UPDATE workshop_enrollments SET order_id = ?, purchase_token = ? WHERE id = ?", [orderId, purchaseToken, e.id]);
  const r = await fulfilWorkshop(orderId, orderId, "google_play");
  await consume();
  res.json({ ok: true, status: r?.status ?? "confirmed" });
}));

// ---------- Admin (mounted under /admin with requireAdmin) ----------
export const workshopsAdminRouter = Router();

const paise = (v: number | null | undefined) => (v == null ? null : Math.round(v * 100));
const workshopEdit = z.object({
  title: z.string().trim().min(4).max(140),
  startsAt: z.string().datetime({ offset: true }).nullable().optional(),
  schedule: z.string().trim().max(200).nullable().optional().transform(v => (v ? v : null)),
  durationMin: z.coerce.number().int().min(30).max(6000).default(300),
  price: z.coerce.number().int().min(1).max(500000),
  earlyPrice: z.coerce.number().int().min(1).max(500000).nullable().optional(),
  earlyUntil: z.string().datetime({ offset: true }).nullable().optional(),
  earlySeats: z.coerce.number().int().min(1).max(10000).nullable().optional(),
  seats: z.coerce.number().int().min(1).max(10000),
  meetingLink: z.string().trim().max(500).nullable().optional().transform(v => (v ? v : null))
    .refine(v => !v || /^https:\/\/\S+$/i.test(v), "The joining link must start with https://"),
  status: z.enum(["draft", "open", "closed", "done"]),
  // Left out: unchanged. Empty: removed.
  brochure: z.string().trim().max(300).optional().transform(v => (v === undefined ? undefined : v || null))
    .refine(v => !v || /^([\w./-]+\.pdf|https:\/\/\S+)$/i.test(v), "The brochure must be a PDF path like brochures/my-course.pdf, or an https:// link"),
}).superRefine((b, ctx) => {
  if (b.earlyPrice != null && b.earlyPrice >= b.price) ctx.addIssue({ code: "custom", path: ["earlyPrice"], message: "The early-bird price must be lower than the full price" });
  if (b.status === "open" && !b.startsAt) ctx.addIssue({ code: "custom", path: ["startsAt"], message: "Set the start date before opening enrolment" });
});
const slugBody = z.object({ slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,58}$/, "Use lowercase letters, numbers and dashes, e.g. riverpod-crash-course") });

workshopsAdminRouter.get("/workshops", wrap(async (_req, res) => {
  const rows = await query<any>("SELECT * FROM workshops ORDER BY (status = 'done'), COALESCE(starts_at, '2999-01-01') DESC, id DESC");
  const counts = await query<any>("SELECT workshop_id, SUM(status = 'confirmed') AS paid, SUM(CASE WHEN status = 'confirmed' THEN amount ELSE 0 END) AS revenue, SUM(status = 'refunded') AS refunded FROM workshop_enrollments GROUP BY workshop_id");
  res.json({ items: rows.map(w => {
    const c = counts.find(x => Number(x.workshop_id) === Number(w.id));
    return {
      id: Number(w.id), slug: w.slug, title: w.title, status: w.status,
      startsAt: w.starts_at ? new Date(w.starts_at).toISOString() : null, schedule: w.schedule, durationMin: Number(w.duration_min),
      price: rupees(w.price), earlyPrice: rupees(w.early_price), earlyUntil: w.early_until ? new Date(w.early_until).toISOString() : null,
      earlySeats: w.early_seats == null ? null : Number(w.early_seats), seats: Number(w.seats), meetingLink: w.meeting_link, brochure: w.brochure ?? null,
      enrolled: Number(c?.paid ?? 0), refunded: Number(c?.refunded ?? 0), revenue: rupees(Number(c?.revenue ?? 0)),
    };
  }) });
}));

workshopsAdminRouter.post("/workshops", wrap(async (req, res) => {
  const { slug } = slugBody.parse(req.body);
  const b = workshopEdit.parse({ status: "draft", ...req.body });
  const [dup] = await query("SELECT id FROM workshops WHERE slug = ?", [slug]);
  if (dup) throw new HttpError(409, "A course with this link name already exists.");
  const r = await exec(`INSERT INTO workshops (slug, title, starts_at, schedule, duration_min, price, early_price, early_until, early_seats, seats, meeting_link, status, brochure)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [slug, b.title, b.startsAt ? new Date(b.startsAt) : null, b.schedule, b.durationMin, paise(b.price), paise(b.earlyPrice), b.earlyUntil ? new Date(b.earlyUntil) : null, b.earlySeats ?? null, b.seats, b.meetingLink, b.status, b.brochure ?? null]);
  res.status(201).json({ id: Number(r.insertId) });
}));

workshopsAdminRouter.put("/workshops/:id", wrap(async (req, res) => {
  const b = workshopEdit.parse(req.body);
  const r = await exec(`UPDATE workshops SET title = ?, starts_at = ?, schedule = ?, duration_min = ?, price = ?, early_price = ?, early_until = ?, early_seats = ?, seats = ?, meeting_link = ?, status = ?, brochure = IF(?, ?, brochure) WHERE id = ?`,
    [b.title, b.startsAt ? new Date(b.startsAt) : null, b.schedule, b.durationMin, paise(b.price), paise(b.earlyPrice), b.earlyUntil ? new Date(b.earlyUntil) : null, b.earlySeats ?? null, b.seats, b.meetingLink, b.status,
     b.brochure !== undefined ? 1 : 0, b.brochure ?? null, Number(req.params.id) || 0]);
  if (!r.affectedRows) throw new HttpError(404, "Course not found.");
  res.json({ ok: true });
}));

workshopsAdminRouter.get("/workshops/:id/enrollments", wrap(async (req, res) => {
  const rows = await query<any>("SELECT * FROM workshop_enrollments WHERE workshop_id = ? AND status IN ('confirmed','refunded') ORDER BY paid_at DESC", [Number(req.params.id) || 0]);
  res.json({ items: rows.map(e => ({ id: Number(e.id), name: e.name, email: e.email, phone: e.phone, amount: rupees(e.amount), early: !!e.early, status: e.status, paymentId: e.payment_id, paidAt: e.paid_at, channel: e.channel })) });
}));

workshopsAdminRouter.patch("/workshop-enrollments/:id", wrap(async (req, res) => {
  const { status } = z.object({ status: z.enum(["refunded"]) }).parse(req.body);
  const id = Number(req.params.id) || 0;
  const [paid] = await query<any>("SELECT e.uid, w.slug FROM workshop_enrollments e JOIN workshops w ON w.id = e.workshop_id WHERE e.id = ? AND e.status = 'confirmed'", [id]);
  const r = await exec("UPDATE workshop_enrollments SET status = ? WHERE id = ? AND status = 'confirmed'", [status, id]);
  if (!r.affectedRows) throw new HttpError(404, "Only a paid enrolment can be marked refunded.");
  const batchKey = paid ? await batchKeyForSlug(paid.slug).catch(() => null) : null;
  if (batchKey) await markEnrollmentRefunded(paid.uid, batchKey).catch(() => 0);
  res.json({ ok: true });
}));
