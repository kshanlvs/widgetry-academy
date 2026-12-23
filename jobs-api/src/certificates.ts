// Completion certificates: eligibility, issuing (PDF + email), public verification and revocation.
// A certificate is only "authentic" if its id is in our database AND its signature matches the stored details.
// A PDF someone else makes, with an id we never issued, fails the lookup.
import { createHmac, randomInt } from "node:crypto";
import path from "node:path";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { query, exec } from "./db.js";
import { wrap, HttpError } from "./errors.js";
import { canSendMail, sendMail } from "./mailer.js";
import { requireAuth } from "./auth.js";
import { LEGACY_LABEL, certificateTitle, courseLabel } from "./courses.js";

type Row = Record<string, any>;

/** The course name a certificate was signed with: saved on the certificate when it was issued, so renaming a course later never affects it. */
const labelOf = (c: Row): string => c.course_label || LEGACY_LABEL[c.course] || c.course;

const VERIFY_BASE = process.env.CERT_VERIFY_BASE || "https://widgetryacademy.in";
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

// Eligibility: attended every held session of the batch, practice tasks and demo day done, batch not cancelled.
async function eligibility(batchId: number) {
  const rows = await query<Row>(
    `SELECT m.id AS member_id, m.name, m.email, m.practice_done, m.demo_done,
       (SELECT COUNT(*) FROM batch_attendance a JOIN batch_sessions s ON s.id = a.session_id
          WHERE a.member_id = m.id AND s.status = 'held' AND a.status IN ('present','late')) AS attended,
       (SELECT COUNT(*) FROM batch_sessions s WHERE s.batch_id = b.id AND s.status <> 'cancelled') AS total_sessions,
       b.id AS batch_id, b.title AS batch_title, b.course, b.status AS batch_status, b.duration_min, b.total_sessions AS batch_sessions,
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
    const required = Number(r.total_sessions);
    if (required === 0 || Number(r.attended) < required) reasons.push(`Attended ${r.attended} of ${required} sessions (needs all)`);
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

const COURSE_TITLE: Record<string, string> = {
  "flutter-10-days": "Mobile App Development with Flutter",
  "bloc-crash-course": "Bloc Crash Course: State Management in Flutter",
  "flutter-clean-architecture": "Flutter, Bloc & Clean Architecture",
};
const ASSET_DIR = path.join(process.cwd(), "assets", "certificate");
const PDF_COLOURS = { deep: "#0C2A23", accent: "#0F6B56", gold: "#C98A00", paper: "#FFFDF7", ink: "#14231D", body: "#2B3D35", muted: "#56695F", line: "#D8E2DC", chip: "#3B5249" };

/** What the training was in. The original courses keep the sentence their certificates have always had. */
const certificateBody = (key: string, label: string) => (LEGACY_LABEL[key] ? undefined : `in ${label}, including the course project.`);

export type CertPdf = { id: string; name: string; course: string; batchTitle: string; startS: string; endS: string; hours: number; verifyUrl: string; qr: Buffer; sample?: boolean; body?: string };

/** Renders the certificate in the website's sample design. sample: true adds the SAMPLE watermark (for previews only). */
export function renderPdf(p: CertPdf): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("Unbounded", path.join(ASSET_DIR, "Unbounded-Regular.ttf"));
    doc.registerFont("Unbounded-Bold", path.join(ASSET_DIR, "Unbounded-Bold.ttf"));
    doc.registerFont("DM", path.join(ASSET_DIR, "DMSans-Regular.ttf"));
    doc.registerFont("DM-Medium", path.join(ASSET_DIR, "DMSans-Medium.ttf"));
    doc.registerFont("DM-Bold", path.join(ASSET_DIR, "DMSans-Bold.ttf"));
    doc.registerFont("Mono", path.join(ASSET_DIR, "JetBrainsMono-Regular.ttf"));
    doc.registerFont("Script", path.join(ASSET_DIR, "DancingScript-Bold.ttf"));

    const W = doc.page.width, H = doc.page.height;           // 841.89 x 595.28
    const u = W / 760;                                       // the website's design is drawn on a 760-unit width
    const C = PDF_COLOURS;

    // Paper, stripes and the double border
    doc.rect(0, 0, W, H).fill(C.paper);
    doc.save();
    doc.rect(u * 26, u * 26, W - u * 52, H - u * 52).clip();
    doc.opacity(0.04);
    for (let x = -H; x < W + H; x += u * 14) {
      doc.moveTo(x, 0).lineTo(x + H, H).lineWidth(u * 2).strokeColor(C.accent).stroke();
    }
    doc.restore();
    const bx = u * 26 + u * 3;
    doc.rect(bx, bx, W - 2 * bx, H - 2 * bx).lineWidth(u * 2).strokeColor(C.accent).stroke();
    const ox = bx + u * 9;
    doc.rect(ox, ox, W - 2 * ox, H - 2 * ox).lineWidth(u * 1).strokeColor(C.gold).stroke();

    const padX = u * 44 + ox, padTop = u * 30 + ox;
    const left = padX, right = W - padX;

    // Top row: brand on the left, certificate ID and verify QR on the right
    doc.image(path.join(ASSET_DIR, "logo.png"), left, padTop, { width: u * 38, height: u * 38 });
    doc.fillColor(C.deep).font("Unbounded-Bold").fontSize(u * 15).text("Widgetry Academy", left + u * 48, padTop + u * 4, { lineBreak: false });
    doc.fillColor(C.muted).font("Mono").fontSize(u * 8).text("LEARN · BUILD · SHIP", left + u * 48, padTop + u * 24, { lineBreak: false, characterSpacing: u * 2 });
    doc.fillColor(C.muted).font("Mono").fontSize(u * 10).text(`Certificate ID\n${p.id}`, right - u * 240, padTop + u * 2, { width: u * 240, align: "right", lineGap: u * 2 });
    doc.image(p.qr, right - u * 46, padTop + u * 34, { width: u * 46, height: u * 46 });
    doc.fillColor(C.muted).font("DM").fontSize(u * 7.5).text("Verify this certificate", right - u * 150, padTop + u * 84, { width: u * 104, align: "right" });

    // Middle block (fixed positions so nothing collides with the footer)
    const cx = W / 2;
    const C_W = right - padX;
    doc.fillColor(C.gold).font("Mono").fontSize(u * 11).text("CERTIFICATE OF COMPLETION", 0, u * 0 + 172, { align: "center", width: W, characterSpacing: u * 2.6, lineBreak: false });
    const title = COURSE_TITLE[p.course] || p.course;
    // A long course name shrinks to fit on its one line
    let titleSize = u * 23;
    doc.font("Unbounded-Bold").fontSize(titleSize);
    while (titleSize > u * 12 && doc.widthOfString(title) > C_W) doc.fontSize(titleSize -= u);
    doc.fillColor(C.deep).text(title, padX, 188, { width: C_W, align: "center", lineBreak: false });
    doc.fillColor(C.muted).font("DM").fontSize(u * 13).text("This certificate is proudly presented to", padX, 224, { width: C_W, align: "center", lineBreak: false });
    doc.fillColor(C.accent).font("Unbounded-Bold").fontSize(u * 30).text(p.name, padX, 242, { width: C_W, align: "center", lineBreak: false });
    doc.moveTo(cx - u * 230, 288).lineTo(cx + u * 230, 288).lineWidth(u * 1.5).strokeColor(C.line).stroke();

    // Body: two centred lines, the hours in bold (measured, so the bold part centres correctly)
    const bodyLine1Lead = "for completing ";
    const bodyLine1Bold = `${p.hours} hours of hands-on, instructor-led training`;
    const bodyLine2 = p.body || "in cross-platform mobile app development and delivering a working app as a capstone project.";
    const bodySize = u * 13.5;
    doc.font("DM").fontSize(bodySize);
    const wLead = doc.widthOfString(bodyLine1Lead);
    doc.font("DM-Bold").fontSize(bodySize);
    const wBold = doc.widthOfString(bodyLine1Bold);
    let bx1 = cx - (wLead + wBold) / 2;
    doc.font("DM").fontSize(bodySize).fillColor(C.body).text(bodyLine1Lead, bx1, 302, { lineBreak: false });
    doc.font("DM-Bold").fillColor(C.deep).text(bodyLine1Bold, bx1 + wLead, 302, { lineBreak: false });
    doc.font("DM").fillColor(C.body).fontSize(bodySize).text(bodyLine2, padX, 320, { width: C_W, align: "center", lineBreak: false });

    // Footer: signature, seal, date
    const footY = 436;
    const colW = (right - left - u * 40) / 3;
    doc.fillColor(C.deep).font("Script").fontSize(u * 26).text("Kishan Sharma", left, footY, { width: colW, align: "left", lineBreak: false });
    doc.moveTo(left, footY + u * 32).lineTo(left + colW, footY + u * 32).lineWidth(u * 1).strokeColor("#9FB2A8").stroke();
    doc.fillColor(C.deep).font("DM-Bold").fontSize(u * 12).text("Kishan Kumar Sharma", left, footY + u * 38, { width: colW, lineBreak: false });
    doc.fillColor(C.muted).font("DM").fontSize(u * 10.5).text("Founder & CEO, Widgetry Academy", left, footY + u * 54, { width: colW, lineBreak: false });

    const sealR = u * 40, sealX = W / 2, sealY = footY + u * 24;
    const grad = doc.radialGradient(sealX - sealR * 0.3, sealY - sealR * 0.4, 2, sealX, sealY, sealR);
    grad.stop(0, "#FFCF4D").stop(0.7, "#C98A00").stop(1, "#C98A00");
    doc.circle(sealX, sealY, sealR + u * 4).fill(C.paper);
    doc.circle(sealX, sealY, sealR).fill(grad);
    doc.fillColor("#3A2800").font("Unbounded-Bold").fontSize(u * 20).text(String(p.hours), sealX - sealR, sealY - u * 17, { width: sealR * 2, align: "center", lineBreak: false });
    doc.fontSize(u * 9).text("HOURS", sealX - sealR, sealY + u * 6, { width: sealR * 2, align: "center", lineBreak: false });
    doc.text("HANDS-ON", sealX - sealR, sealY + u * 17, { width: sealR * 2, align: "center", lineBreak: false });

    const dateText = new Date(p.endS + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const rx = right - colW;
    doc.fillColor(C.deep).font("Mono").fontSize(u * 13).text(dateText, rx, footY + u * 10, { width: colW, align: "right", lineBreak: false });
    doc.moveTo(rx, footY + u * 32).lineTo(right, footY + u * 32).lineWidth(u * 1).strokeColor("#9FB2A8").stroke();
    doc.fillColor(C.deep).font("DM-Bold").fontSize(u * 12).text("Date of completion", rx, footY + u * 38, { width: colW, align: "right", lineBreak: false });
    doc.fillColor(C.muted).font("DM").fontSize(u * 10.5).text(p.sample ? "Sample" : "Kolkata, India", rx, footY + u * 54, { width: colW, align: "right", lineBreak: false });

    if (p.sample) {
      doc.save();
      doc.opacity(0.1).fillColor("#D64545").font("Unbounded-Bold").fontSize(u * 120).rotate(-18, { origin: [W / 2, H / 2] })
        .text("SAMPLE", 0, H / 2 - u * 70, { width: W, align: "center", lineBreak: false });
      doc.restore();
    }
    doc.end();
  });
}

async function makeCertificate(e: Awaited<ReturnType<typeof eligibility>>[number]): Promise<{ id: string }> {
  const r = e._row;
  const fields = { name: r.name as string, course: await courseLabel(r.course), batch_title: r.batch_title as string, start_s: r.start_s as string, end_s: r.end_s as string };
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newCertId();
    const sig = signature({ id, ...fields });
    try {
      await exec(
        `INSERT INTO certificates (id, batch_id, member_id, name, course, course_label, batch_title, start_date, end_date, signature) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [id, r.batch_id, r.member_id, fields.name, r.course, fields.course, fields.batch_title, fields.start_s, fields.end_s, sig]);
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
    const hours = Math.round((Number(r.batch_sessions) * Number(r.duration_min)) / 60);
    const pdf = await renderPdf({
      id, name: r.name, course: await certificateTitle(r.course), body: certificateBody(r.course, await courseLabel(r.course)), batchTitle: r.batch_title,
      startS: r.start_s, endS: r.end_s, hours, verifyUrl, qr,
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
    `SELECT id, name, course, course_label, batch_title, DATE_FORMAT(start_date,'%Y-%m-%d') AS start_s, DATE_FORMAT(end_date,'%Y-%m-%d') AS end_s,
            issued_at, status, signature FROM certificates WHERE id = ?`, [id]);
  if (!c) return res.status(404).json({ valid: false, authentic: false, reason: "not-found" });
  const authentic = signature({ id: c.id, name: c.name, course: labelOf(c), batch_title: c.batch_title, start_s: c.start_s, end_s: c.end_s }) === c.signature;
  res.json({
    valid: authentic && c.status === "valid",
    authentic,
    status: c.status,
    reason: !authentic ? "altered" : c.status === "revoked" ? "revoked" : "ok",
    id: c.id,
    name: c.name,
    course: labelOf(c),
    batchTitle: c.batch_title,
    startDate: c.start_s,
    endDate: c.end_s,
    issuedAt: new Date(c.issued_at).toISOString(),
  });
}));

// ---------- student: own certificates ----------
// Only the signed-in student's own certificates. The PDF is rebuilt from the stored details, after the signature check.
const certRowSql = `SELECT c.id, c.name, c.course, c.course_label, c.batch_title, c.status, c.signature, c.issued_at,
       DATE_FORMAT(c.start_date, '%Y-%m-%d') AS start_s, DATE_FORMAT(c.end_date, '%Y-%m-%d') AS end_s,
       b.total_sessions, b.duration_min
     FROM certificates c
     JOIN batch_members m ON m.id = c.member_id
     JOIN batches b ON b.id = c.batch_id`;

function isAuthentic(c: Row): boolean {
  return signature({ id: c.id, name: c.name, course: labelOf(c), batch_title: c.batch_title, start_s: c.start_s, end_s: c.end_s }) === c.signature;
}

export const studentCertificatesRouter = Router();
studentCertificatesRouter.use("/me/certificates", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

studentCertificatesRouter.get("/me/certificates", requireAuth, wrap(async (req, res) => {
  const rows = await query<Row>(`${certRowSql} WHERE m.uid = ? ORDER BY c.issued_at DESC`, [req.user!.uid]);
  res.json({
    certificates: rows.map(c => ({
      id: c.id,
      name: c.name,
      course: labelOf(c),
      batchTitle: c.batch_title,
      startDate: c.start_s,
      endDate: c.end_s,
      issuedAt: new Date(c.issued_at).toISOString(),
      status: c.status,
      authentic: isAuthentic(c),
      verifyUrl: `${VERIFY_BASE}/verify.html?id=${c.id}`,
      pdfPath: `/me/certificates/${c.id}/pdf`,
    })),
  });
}));

studentCertificatesRouter.get("/me/certificates/:id/pdf", requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id || "").trim().toUpperCase();
  if (!CERT_ID.test(id)) throw new HttpError(404, "Certificate not found.");
  const [c] = await query<Row>(`${certRowSql} WHERE c.id = ? AND m.uid = ?`, [id, req.user!.uid]);
  if (!c) throw new HttpError(404, "Certificate not found.");
  if (c.status !== "valid") throw new HttpError(403, "This certificate has been revoked. Contact us if you think this is a mistake.");
  if (!isAuthentic(c)) throw new HttpError(409, "This certificate's details don't match our records. Please contact us.");
  const verifyUrl = `${VERIFY_BASE}/verify.html?id=${c.id}`;
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 300 });
  const pdf = await renderPdf({
    id: c.id, name: c.name, course: labelOf(c), body: certificateBody(c.course, labelOf(c)), batchTitle: c.batch_title,
    startS: c.start_s, endS: c.end_s, hours: Math.round((Number(c.total_sessions) * Number(c.duration_min)) / 60), verifyUrl, qr,
  });
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Widgetry-Certificate-${c.id}.pdf"`, "Cache-Control": "private, no-store" });
  res.send(pdf);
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
