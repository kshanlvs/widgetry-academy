// Student feedback: anyone can send a rating, a course and a comment.
// Comments appear on the site only after an admin approves them.
import { Router } from "express";
import { z } from "zod";
import { query, exec } from "../db.js";
import { wrap, HttpError } from "../errors.js";
import { assertCourseKey } from "../courses.js";

export const FEEDBACK_EXTRAS = ["app-mentorship", "mock-interview", "other"] as const;

const feedbackBody = z.object({
  rating: z.coerce.number().int("Pick a rating from 1 to 5").min(1, "Pick a rating from 1 to 5").max(5, "Pick a rating from 1 to 5"),
  course: z.string().trim().min(1, "Choose a course").max(40, "Choose a course"),
  name: z.string().trim().max(60, "Name is too long").optional().transform(v => v || null),
  comment: z.string().trim().min(10, "Please write at least 10 characters").max(1000, "Please keep it under 1000 characters"),
});

export const feedbackRouter = Router();

// Public: send feedback (signed in or not)
feedbackRouter.post("/feedback", wrap(async (req, res) => {
  const b = feedbackBody.parse(req.body);
  b.course = await assertCourseKey(b.course, { extra: FEEDBACK_EXTRAS });
  await exec(
    "INSERT INTO feedback (uid, name, course, rating, comment) VALUES (?, ?, ?, ?, ?)",
    [req.user?.uid ?? null, b.name, b.course, b.rating, b.comment]);
  res.status(201).json({ ok: true });
}));

// Public: approved feedback for the website
feedbackRouter.get("/feedback/approved", wrap(async (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  const rows = await query<{ name: string | null; course: string; rating: number; comment: string; created_at: Date }>(
    "SELECT name, course, rating, comment, created_at FROM feedback WHERE approved = 1 ORDER BY created_at DESC LIMIT 30");
  res.json({ items: rows });
}));

// Admin: every submission, newest first
export const feedbackAdminRouter = Router();

feedbackAdminRouter.get("/feedback", wrap(async (_req, res) => {
  const rows = await query(
    "SELECT id, name, course, rating, comment, approved, uid, created_at FROM feedback ORDER BY created_at DESC LIMIT 300");
  res.json({ items: rows });
}));

// Admin: show or hide one comment on the site
feedbackAdminRouter.post("/feedback/:id/approve", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "Invalid feedback id.");
  const approved = req.body?.approved === false ? 0 : 1;
  await exec("UPDATE feedback SET approved = ? WHERE id = ?", [approved, id]);
  res.json({ ok: true, approved: !!approved });
}));
