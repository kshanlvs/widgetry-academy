// Completion certificates: eligibility, issuing (PDF + email), public verification and revocation.
// A certificate is only "authentic" if its id is in our database AND its signature matches the stored details.
// A PDF someone else makes, with an id we never issued, fails the lookup.
import { createHmac, randomInt } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { query, exec } from "./db.js";
import { wrap, HttpError } from "./errors.js";
import { canSendMail, sendMail } from "./mailer.js";

type Row = Record<string, any>;

export const MIN_SESSIONS = 8;
const VERIFY_BASE = process.env.CERT_VERIFY_BASE || "https://widgetryacademy.in";
const COURSE_LABEL: Record<string, string> = {
  "flutter-10-days": "Flutter in 10 Days",
  "bloc-crash-course": "Bloc Crash Course",
  "flutter-clean-architecture": "Flutter, Bloc & Clean Architecture",
};

// No 0, O, 1, I so IDs are easy to read out loud and type.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CERT_ID = /^WA-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const newCertId = () => `WA-${part()}-${part()}`;

function secret(): string {
  const s = process.env.CERT_SECRET;
  if (!s || s.length < 24) throw new HttpError(503, "Certificates are not set up on this server (CERT_SECRET is missing or too short).");
  return s;
}

type CertFields = { id: string; name: string; course: string; batch_title: string; start_s: string; end_s: string };
function signature(f: CertFields): string {
  const canonical = [f.id, f.name, f.course, f.batch_title, f.start_s, f.end_s].join("|");
  return createHmac("sha256", secret()).update(canonical).digest("hex");
}

// Eligibility: at least MIN_SESSIONS held sessions attended, practice tasks and demo day done, batch not cancelled.
async function eligibility(batchId: number) {
  const rows = await query<Row>(
    `SELECT m.id AS member_id, m.name, m.email, m.practice_done, m.demo_done,
       (SELECT COUNT(*) FROM batch_attendance a JOIN batch_sessions s ON s.id = a.session_id
          WHERE a.member_id = m.id AND s.status = 'held' AND a.status IN ('present','late')) AS attended,
       (SELECT COUNT(*) FROM batch_sessions s WHERE s.batch_id = b.id AND s.status <> 'cancelled') AS total_sessions,
       b.id AS batch_id, b.title AS batch_title, b.course, b.status AS batch_status,
       DATE_FORMAT(b.start_date, '%Y-%m-%d') AS start_s,
       (SELECT DATE_FORMAT(CONVERT_TZ(MAX(s.starts_at), '+00:00', '+05:30'), '%Y-%m-%d') FROM batch_sessions s WHERE s.batch_id = b.id) AS end_s,
       c.id AS cert_id, c.status AS cert_status
     FROM batch_members m
     JOIN batches b ON b.id = m.batch_id
     LEFT JOIN certificates c ON c.member_id = m.id
     WHERE m.batch_id = ?
     ORDER BY m.name`, [batchId]);
  return rows.map(r => {
    const reasons: string[] = [];
    if (Number(r.attended) < MIN_SESSIONS) reasons.push(`Attended ${r.attended} of ${r.total_sessions} sessions (needs ${MIN_SESSIONS})`);
    if (!r.practice_done) reasons.push("Practice tasks not marked done");
    if (!r.demo_done) reasons.push("Demo day not marked done");
    return {
      memberId: Number(r.member_id), name: r.name, email: r.email, batchId: Number(r.batch_id),
      attended: Number(r.attended), totalSessions: Number(r.total_sessions),
      practiceDone: !!r.practice_done, demoDone: !!r.demo_done,
      eligible: reasons.length === 0 && r.batch_status !== "cancelled",
      reasons, certId: r.cert_id ?? null, certStatus: r.cert_status ?? null,
      _row: r,
    };
  });
}

export function renderPdf(p: { id: string; name: string; course: string; batchTitle: string; startS: string; endS: string; verifyUrl: string; qr: Buffer }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const W = doc.page.width, H = doc.page.height;
    doc.rect(18, 18, W - 36, H - 36).lineWidth(3).strokeColor("#0C2A23").stroke();
    doc.rect(28, 28, W - 56, H - 56).lineWidth(0.6).strokeColor("#3FC79F").stroke();
    doc.fillColor("#0F6B56").font("Helvetica-Bold").fontSize(12).text("WIDGETRY ACADEMY", 0, 70, { align: "center", characterSpacing: 3 });
    doc.fillColor("#0C2A23").font("Helvetica-Bold").fontSize(34).text("Certificate of Completion", 0, 100, { align: "center" });
    doc.fillColor("#4F6359").font("Helvetica").fontSize(13).text("This certifies that", 0, 160, { align: "center" });
    doc.fillColor("#0E1F1A").font("Helvetica-Bold").fontSize(30).text(p.name, 0, 185, { align: "center" });
    doc.fillColor("#4F6359").font("Helvetica").fontSize(13).text(
      `has successfully completed ${p.course}, ${p.batchTitle}`, 0, 235, { align: "center" });
    doc.text(`${p.startS} to ${p.endS}`, 0, 254, { align: "center" });
    doc.fillColor("#0E1F1A").font("Helvetica").fontSize(10).text(`Certificate ID: ${p.id}`, 70, H - 120);
    doc.fillColor("#4F6359").fontSize(9).text(`Verify this certificate at ${p.verifyUrl}`, 70, H - 104, { width: 380 });
    doc.image(p.qr, W - 170, H - 180, { width: 100, height: 100 });
    doc.fillColor("#4F6359").fontSize(9).text("Scan to verify", W - 180, H - 72, { width: 120, align: "center" });
    doc.moveTo(W / 2 - 110, H - 215).lineTo(W / 2 + 110, H - 215).lineWidth(0.8).strokeColor("#4F6359").stroke();
    doc.fillColor("#0E1F1A").font("Helvetica-Bold").fontSize(12).text("Kishan Kumar Sharma", W / 2 - 150, H - 207, { width: 300, align: "center" });
    doc.fillColor("#4F6359").font("Helvetica").fontSize(10).text("Founder, Widgetry Academy", W / 2 - 150, H - 192, { width: 300, align: "center" });
    doc.end();
  });
}

async function makeCertificate(e: Awaited<ReturnType<typeof eligibility>>[number]): Promise<{ id: string }> {
  const r = e._row;
  const fields = { name: r.name as string, course: COURSE_LABEL[r.course] || r.course, batch_title: r.batch_title as string, start_s: r.start_s as string, end_s: r.end_s as string };
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newCertId();
    const sig = signature({ id, ...fields });
    try {
      await exec(
        `INSERT INTO certificates (id, batch_id, member_id, name, course, batch_title, start_date, end_date, signature) VALUES (?,?,?,?,?,?,?,?,?)`,
        [id, r.batch_id, r.member_id, fields.name, r.course, fields.batch_title, fields.start_s, fields.end_s, sig]);
      return { id };
    } catch (err: any) {
      if (err?.code !== "ER_DUP_ENTRY") throw err;
      // Either the id collided (retry) or the student already has a certificate (handled by the caller).
    }
  }
  throw new HttpError(500, "Could not create a certificate ID. Please try again.");
}

/** Issues certificates to every eligible student who doesn't have one yet. Emails each with the PDF attached. */
export async function issueCertificates(batchId: number) {
  const list = await eligibility(batchId);
  const issued: { name: string; id: string; mail: "sent" | "failed" | "not-configured" }[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const e of list) {
    if (e.certStatus === "valid") continue;
    if (!e.eligible) { skipped.push({ name: e.name, reason: e.reasons.join("; ") || "Batch cancelled" }); continue; }
    if (e.certStatus === "revoked") { skipped.push({ name: e.name, reason: "Certificate was revoked. Issue a new one manually." }); continue; }
    const { id } = await makeCertificate(e);
    const r = e._row;
    const verifyUrl = `${VERIFY_BASE}/verify.html?id=${id}`;
    const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 300 });
    const pdf = await renderPdf({
      id, name: r.name, course: COURSE_LABEL[r.course] || r.course, batchTitle: r.batch_title,
      startS: r.start_s, endS: r.end_s, verifyUrl, qr,
    });
    let mail: "sent" | "failed" | "not-configured" = "not-configured";
    if (canSendMail()) {
      try {
        await sendMail({
          to: e.email,
          subject: `Your Widgetry Academy certificate: ${r.batch_title}`,
          text: [
            `Hi ${(r.name || "").split(" ")[0] || "there"},`, "",
            `Congratulations on completing ${r.batch_title}. Your certificate is attached.`, "",
            `Certificate ID: ${id}`,
            `Anyone can check it at: ${verifyUrl}`, "",
            "Widgetry Academy",
          ].join("\n"),
          replyTo: "kishantechdev@gmail.com",
          attachment: { filename: `Widgetry-Certificate-${id}.pdf`, content: pdf, contentType: "application/pdf" },
        });
        mail = "sent";
      } catch (err: any) {
        console.warn(`[certificates] email to ${e.email} failed: ${err?.message}`);
        mail = "failed";
      }
    }
    issued.push({ name: r.name, id, mail });
  }
  return { issued, skipped };
}

// ---------- public verification ----------
const verifyLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many checks. Try again in a few minutes." } });

export const certificatesRouter = Router();
certificatesRouter.get("/certificates/:id", verifyLimit, wrap(async (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  const id = String(req.params.id || "").trim().toUpperCase();
  if (!CERT_ID.test(id)) return res.status(404).json({ valid: false, authentic: false, reason: "not-found" });
  const [c] = await query<Row>(
    `SELECT id, name, course, batch_title, DATE_FORMAT(start_date,'%Y-%m-%d') AS start_s, DATE_FORMAT(end_date,'%Y-%m-%d') AS end_s,
            issued_at, status, signature FROM certificates WHERE id = ?`, [id]);
  if (!c) return res.status(404).json({ valid: false, authentic: false, reason: "not-found" });
  const authentic = signature({ id: c.id, name: c.name, course: COURSE_LABEL[c.course] || c.course, batch_title: c.batch_title, start_s: c.start_s, end_s: c.end_s }) === c.signature;
  res.json({
    valid: authentic && c.status === "valid",
    authentic,
    status: c.status,
    reason: !authentic ? "altered" : c.status === "revoked" ? "revoked" : "ok",
    id: c.id,
    name: c.name,
    course: COURSE_LABEL[c.course] || c.course,
    batchTitle: c.batch_title,
    startDate: c.start_s,
    endDate: c.end_s,
    issuedAt: new Date(c.issued_at).toISOString(),
  });
}));

// ---------- admin (mounted behind requireAdmin under /api/admin) ----------
export const certificatesAdminRouter = Router();
certificatesAdminRouter.get("/batches/:id/certificates", wrap(async (req, res) => {
  const list = await eligibility(Number(req.params.id));
  res.json({ members: list.map(({ _row, ...m }) => m) });
}));
certificatesAdminRouter.post("/batches/:id/certificates/issue", wrap(async (req, res) => {
  const result = await issueCertificates(Number(req.params.id));
  res.json({ ok: true, ...result });
}));
certificatesAdminRouter.post("/members/:id/checklist", wrap(async (req, res) => {
  const body = (req.body ?? {}) as { practiceDone?: boolean; demoDone?: boolean };
  const sets: string[] = [], vals: unknown[] = [];
  if (typeof body.practiceDone === "boolean") { sets.push("practice_done = ?"); vals.push(body.practiceDone ? 1 : 0); }
  if (typeof body.demoDone === "boolean") { sets.push("demo_done = ?"); vals.push(body.demoDone ? 1 : 0); }
  if (!sets.length) throw new HttpError(400, "Nothing to change.");
  await exec(`UPDATE batch_members SET ${sets.join(", ")} WHERE id = ?`, [...vals, Number(req.params.id)]);
  res.json({ ok: true });
}));
certificatesAdminRouter.post("/certificates/:id/revoke", wrap(async (req, res) => {
  const id = String(req.params.id || "").toUpperCase();
  if (!CERT_ID.test(id)) throw new HttpError(400, "Not a valid certificate ID.");
  await exec("UPDATE certificates SET status = 'revoked' WHERE id = ?", [id]);
  res.json({ ok: true });
}));
