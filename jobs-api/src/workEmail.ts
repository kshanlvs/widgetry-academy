// Proving a work email: a 6-digit code sent to it. It shows the person can open that inbox, and, when the address is
// on the company website's own domain, that they are connected to that domain. It does not prove a company is genuine:
// every job is still reviewed.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { config } from "./config.js";
import { exec, query } from "./db.js";
import { HttpError } from "./errors.js";
import { canMailJobs, mailCode } from "./jobMail.js";
import type { AuthUser } from "./auth.js";

const CODE_MINUTES = 10, MAX_ATTEMPTS = 5, RESEND_SECONDS = 60, CODES_PER_ADDRESS_PER_HOUR = 5;

// Free and throwaway mailboxes: anyone can open one, so they say nothing about the company
const FREE = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "ymail.com", "rocketmail.com", "outlook.com", "outlook.in", "hotmail.com", "live.com", "live.in", "msn.com",
  "icloud.com", "me.com", "mac.com", "rediffmail.com", "rediff.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "zoho.com", "zohomail.com", "zohomail.in", "gmx.com", "gmx.net", "mail.com", "yandex.com", "tutanota.com", "fastmail.com", "hey.com",
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com", "sharklasers.com", "trashmail.com", "getnada.com", "maildrop.cc", "dispostable.com"]);

export const emailDomain = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** Is the address on the company website's domain? Subdomains count both ways (careers.acme.com and @acme.com). */
export function domainMatches(email: string, website: string | null | undefined) {
  const d = emailDomain(email);
  if (!website || !d.includes(".") || FREE.has(d)) return false;
  let host: string;
  try { host = new URL(website).hostname.toLowerCase().replace(/^www\./, ""); } catch { return false; }
  return host.includes(".") && (host === d || host.endsWith("." + d) || d.endsWith("." + host));
}

/** What the admin sees about a contact address. */
export const emailCheck = (email: string, website: string | null | undefined, verified: boolean) =>
  ({ domain: emailDomain(email), verified, free: FREE.has(emailDomain(email)), matchesWebsite: domainMatches(email, website) });

/** Needed only while the server can send email, so a missing email setup never stops companies from posting. */
export const verificationRequired = () => canMailJobs();

const markVerified = (uid: string, email: string) => query(
  "INSERT INTO email_verifications (uid, email, verified_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE verified_at = COALESCE(verified_at, VALUES(verified_at)), code_hash = NULL", [uid, email]);

export async function isVerified(u: AuthUser, email: string) {
  const [r] = await query("SELECT verified_at FROM email_verifications WHERE uid = ? AND email = ?", [u.uid, email]);
  if (r?.verified_at) return true;
  // Signed in with this very address, already confirmed by Google or by the sign-in email
  if (u.emailVerified && u.email?.toLowerCase() === email) { await markVerified(u.uid, email); return true; }
  return false;
}

/** 428 tells the job form to ask for the code. */
export async function requireVerified(u: AuthUser, email: string) {
  if (!(await isVerified(u, email)) && verificationRequired()) throw new HttpError(428, "Please confirm your work email with the code we send you.", { verifyEmail: email });
}

const hash = (uid: string, email: string, code: string) => createHash("sha256").update(`${config.hashSalt}|work-email|${uid}|${email}|${code}`).digest("hex");

export async function sendCode(u: AuthUser, email: string) {
  if (await isVerified(u, email)) return { verified: true };
  if (!verificationRequired()) throw new HttpError(503, "We can't send emails right now. Please try again later.");
  const [recent] = await query("SELECT TIMESTAMPDIFF(SECOND, MAX(sent_at), UTC_TIMESTAMP()) AS ago FROM email_verifications WHERE uid = ? AND email = ?", [u.uid, email]);
  if (recent?.ago != null && Number(recent.ago) < RESEND_SECONDS) return { sent: true, waitSeconds: RESEND_SECONDS - Number(recent.ago) };   // the last code still works
  // Whoever asks, one address never gets many codes: nobody can use this form to flood a stranger's inbox
  const [{ n }] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM email_verifications WHERE email = ? AND uid <> ? AND sent_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR", [email, u.uid]);
  if (Number(n) >= CODES_PER_ADDRESS_PER_HOUR) throw new HttpError(429, "Too many codes were sent to this address. Please try again in an hour.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await query(`INSERT INTO email_verifications (uid, email, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, UTC_TIMESTAMP() + INTERVAL ${CODE_MINUTES} MINUTE, 0, UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), expires_at = VALUES(expires_at), attempts = 0, sent_at = VALUES(sent_at)`, [u.uid, email, hash(u.uid, email, code)]);
  if (!(await mailCode(email, code, CODE_MINUTES))) {
    await query("UPDATE email_verifications SET code_hash = NULL, sent_at = NULL WHERE uid = ? AND email = ?", [u.uid, email]);
    throw new HttpError(503, "We couldn't send the code. Check the address and try again.");
  }
  return { sent: true, waitSeconds: RESEND_SECONDS };
}

export async function checkCode(u: AuthUser, email: string, code: string) {
  // The attempt is counted before the code is compared, so guesses sent at the same time all count
  const tried = await exec("UPDATE email_verifications SET attempts = attempts + 1 WHERE uid = ? AND email = ? AND code_hash IS NOT NULL AND expires_at > UTC_TIMESTAMP() AND attempts < ?", [u.uid, email, MAX_ATTEMPTS]);
  if (!tried.affectedRows) throw new HttpError(400, "This code has expired or was tried too many times. Send a new one.");
  const [r] = await query("SELECT code_hash FROM email_verifications WHERE uid = ? AND email = ?", [u.uid, email]);
  if (!r?.code_hash || !timingSafeEqual(Buffer.from(r.code_hash), Buffer.from(hash(u.uid, email, code)))) throw new HttpError(400, "That code isn't right. Check the email and try again.");
  await markVerified(u.uid, email);
}
