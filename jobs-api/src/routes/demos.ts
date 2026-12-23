// Free demo class bookings. The site records each request, then opens WhatsApp
// with the details filled in, so the team can confirm the time.
import { Router } from "express";
import { z } from "zod";
import { query, exec } from "../db.js";
import { requireAuth } from "../auth.js";
import { wrap, HttpError } from "../errors.js";
import { sendMail, canSendMail } from "../mailer.js";
import { buildInvite, parseIstLocal } from "../demoInvite.js";
import { assertCourseKey, courseLabel } from "../courses.js";

export const DEMO_STATUSES = ["booked", "attended", "no_show", "offered", "enrolled", "declined"] as const;

const demoBody = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(60, "Name is too long"),
  phone: z.string().trim()
    // Stored with the country code, so WhatsApp links work. A bare 10-digit Indian mobile gets 91.
    .transform(v => v.replace(/\D/g, "").replace(/^0?([6-9]\d{9})$/, "91$1"))
    .refine(v => v.length >= 10 && v.length <= 15, "Enter a valid WhatsApp number"),
  email: z.string().trim().max(190).optional().transform(v => (v ? v : null))
    .refine(v => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
  course: z.string().trim().min(1, "Choose a course").max(40, "Choose a course"),
  preferredTime: z.string().trim().max(120).optional().transform(v => v || null),
  background: z.string().trim().max(160).optional().transform(v => v || null),
  website: z.string().optional(), // hidden field for bots: must stay empty
});

export const demosRouter = Router();

// Public: book a demo
demosRouter.post("/demos", wrap(async (req, res) => {
  const raw = req.body ?? {};
  if (typeof raw.website === "string" && raw.website.trim() !== "") {
    res.status(201).json({ ok: true }); // pretend success for bots
    return;
  }
  const b = demoBody.parse(raw);
  b.course = await assertCourseKey(b.course);
  // A second tap (or booking again the same day) keeps the first request instead of adding another
  const [same] = await query<{ id: number }>(
    "SELECT id FROM demo_bookings WHERE phone = ? AND course = ? AND status = 'booked' AND created_at > NOW() - INTERVAL 1 DAY ORDER BY id DESC LIMIT 1", [b.phone, b.course]);
  if (same) {
    await exec("UPDATE demo_bookings SET name = ?, email = COALESCE(?, email), preferred_time = COALESCE(?, preferred_time), background = COALESCE(?, background), uid = COALESCE(uid, ?) WHERE id = ?",
      [b.name, b.email, b.preferredTime, b.background, req.user?.uid ?? null, same.id]);
    res.status(201).json({ ok: true, id: Number(same.id), already: true });
    return;
  }
  const result = await exec(
    "INSERT INTO demo_bookings (name, phone, email, course, preferred_time, background, uid) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [b.name, b.phone, b.email, b.course, b.preferredTime, b.background, req.user?.uid ?? null]);
  res.status(201).json({ ok: true, id: Number((result as { insertId?: number }).insertId ?? 0) });
  void alertAdmin(b);
}));

/** Tells the admin about a new request, so it can be confirmed quickly. Never affects the booking. */
async function alertAdmin(b: z.infer<typeof demoBody>) {
  if (!canSendMail()) return;
  try {
    await sendMail({
      to: process.env.ADMIN_NOTIFY_EMAIL || "kishantechdev@gmail.com",
      subject: `New demo request: ${b.name}`,
      text: [`${b.name} asked for a free demo of ${await courseLabel(b.course)}.`, "",
        `Best time: ${b.preferredTime ?? "not given"}`, b.background ? `Background: ${b.background}` : "", b.email ? `Email: ${b.email}` : "",
        `WhatsApp: https://wa.me/${b.phone}`, "", "Set the time in Admin → Demo bookings."].filter((l, i, a) => l || a[i - 1]).join("\n"),
    });
  } catch (e: any) { console.warn(`[demos] admin alert failed: ${e?.message}`); }
}

// The signed-in student's own requests, for their dashboard. Requests made before signing in are matched by verified email.
demosRouter.get("/me/demos", requireAuth, wrap(async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const u = req.user!;
  const rows = await query<any>(
    `SELECT id, course, status, preferred_time, scheduled_at, meeting_link, created_at FROM demo_bookings
      WHERE uid = ? ${u.emailVerified && u.email ? "OR (uid IS NULL AND email = ?)" : ""} ORDER BY id DESC LIMIT 5`,
    u.emailVerified && u.email ? [u.uid, u.email] : [u.uid]);
  const demos = [];
  for (const r of rows) demos.push({
    id: Number(r.id), course: r.course, courseName: await courseLabel(r.course), status: r.status, preferredTime: r.preferred_time ?? null,
    scheduledAt: r.scheduled_at ? new Date(r.scheduled_at).toISOString() : null, meetingLink: r.status === "booked" ? r.meeting_link ?? null : null,
  });
  res.json({ demos });
}));

// Admin: every booking, plus counts per status
export const demosAdminRouter = Router();

demosAdminRouter.get("/demos", wrap(async (_req, res) => {
  const items = await query(
    "SELECT id, name, phone, email, course, preferred_time, background, status, day0_at, day1_at, day3_at, notes, DATE_FORMAT(scheduled_at, '%Y-%m-%dT%H:%i:%sZ') AS scheduled_at, meeting_link, invite_sent_at, created_at FROM demo_bookings ORDER BY created_at DESC LIMIT 500");
  const counts = await query<{ status: string; n: number }>(
    "SELECT status, COUNT(*) AS n FROM demo_bookings GROUP BY status");
  const byStatus: Record<string, number> = Object.fromEntries(DEMO_STATUSES.map(s => [s, 0]));
  for (const c of counts) byStatus[c.status] = Number(c.n);
  res.json({ items, counts: byStatus });
}));

const STAGE_COLUMN = { day0: "day0_at", day1: "day1_at", day3: "day3_at" } as const;

// Admin: change a booking's status, record a follow-up, or save a note
demosAdminRouter.post("/demos/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "Invalid booking id.");
  const body = z.object({
    status: z.enum(DEMO_STATUSES).optional(),
    stage: z.enum(["day0", "day1", "day3"]).optional(),
    notes: z.string().trim().max(500).optional(),
  }).parse(req.body ?? {});
  if (body.status) await exec("UPDATE demo_bookings SET status = ? WHERE id = ?", [body.status, id]);
  if (body.stage) {
    // The column name comes from a fixed map above, never from the request
    await exec(`UPDATE demo_bookings SET ${STAGE_COLUMN[body.stage]} = COALESCE(${STAGE_COLUMN[body.stage]}, NOW()) WHERE id = ?`, [id]);
  }
  if (body.notes !== undefined) await exec("UPDATE demo_bookings SET notes = ? WHERE id = ?", [body.notes || null, id]);
  res.json({ ok: true });
}));

// Admin: schedule the demo and email the student the time, link and a calendar invite.
// WhatsApp cannot be sent from the server without the WhatsApp Business API, so the
// response includes a wa.me link that the admin opens and sends by hand.
demosAdminRouter.post("/demos/:id/schedule", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "Invalid booking id.");
  const body = z.object({
    scheduledAt: z.string().trim(),
    meetingLink: z.string().trim().max(300)
      .refine(v => /^https:\/\/\S+$/.test(v), "Enter the full meeting link, starting with https://"),
  }).parse(req.body ?? {});
  const when = parseIstLocal(body.scheduledAt);
  if (!when) throw new HttpError(400, "Choose a valid date and time.");
  const [b] = await query<{ id: number; name: string; phone: string; email: string | null; course: string }>(
    "SELECT id, name, phone, email, course FROM demo_bookings WHERE id = ?", [id]);
  if (!b) throw new HttpError(404, "Booking not found.");

  await exec(
    "UPDATE demo_bookings SET scheduled_at = ?, meeting_link = ?, status = IF(status = 'declined', 'booked', status) WHERE id = ?",
    [when.toISOString().slice(0, 19).replace("T", " "), body.meetingLink, id]);

  let emailSent = false;
  let emailError: string | null = null;
  if (!b.email) emailError = "No email address was given for this booking.";
  else if (!canSendMail()) emailError = "Email is not set up on the server yet.";
  else {
    try {
      const inv = buildInvite({ name: b.name, course: b.course, courseName: await courseLabel(b.course), when, link: body.meetingLink, uid: id });
      await sendMail({
        to: b.email,
        subject: inv.subject,
        text: inv.text,
        replyTo: "kishantechdev@gmail.com",
        attachment: { filename: "demo-class.ics", content: inv.ics, contentType: "text/calendar" },
      });
      emailSent = true;
      await exec("UPDATE demo_bookings SET invite_sent_at = NOW() WHERE id = ?", [id]);
    } catch (e) {
      emailError = e instanceof Error ? e.message : "Email could not be sent.";
    }
  }

  const inv = buildInvite({ name: b.name, course: b.course, courseName: await courseLabel(b.course), when, link: body.meetingLink, uid: id });
  const firstName = b.name.trim().split(/\s+/)[0] || "there";
  const waText = `Hi ${firstName}, your free demo class is confirmed for ${inv.when}.\nJoin here: ${body.meetingLink}\n\nI've also emailed the details. Kishan, Widgetry Academy`;
  const whatsappUrl = `https://wa.me/${b.phone.replace(/\D/g, "")}?text=${encodeURIComponent(waText)}`;
  res.json({ ok: true, emailSent, emailError, whatsappUrl });
}));
