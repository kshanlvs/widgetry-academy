// Transactional email through Resend's HTTP API.
// Configure with RESEND_API_KEY and MAIL_FROM (a sender on a domain verified in Resend).
const env = process.env;

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  attachment?: { filename: string; content: string | Buffer; contentType: string };
}

export const canSendMail = () => !!(env.RESEND_API_KEY && env.MAIL_FROM);

export async function sendMail(m: Mail): Promise<void> {
  if (!canSendMail()) throw new Error("Email is not configured on the server (RESEND_API_KEY and MAIL_FROM).");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [m.to],
      subject: m.subject,
      text: m.text,
      ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      ...(m.attachment ? { attachments: [{ filename: m.attachment.filename, content: Buffer.from(m.attachment.content).toString("base64") }] } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Email provider refused the message (${res.status}).`);
}
