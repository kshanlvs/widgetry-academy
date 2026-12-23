// Builds the demo invitation: the email text and a calendar (.ics) file.
// Demo times are entered in India time (IST, UTC+05:30).
export const DEMO_MINUTES = 60;

export const COURSE_NAMES: Record<string, string> = {
  "flutter-10-days": "Flutter in 10 Days",
  "bloc-crash-course": "Bloc Crash Course",
  "flutter-clean-architecture": "Flutter, Bloc & Clean Architecture",
};

/** Parses "YYYY-MM-DDTHH:mm" (IST) into a Date, or null if invalid. */
export function parseIstLocal(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const istFormat = (d: Date) => d.toLocaleString("en-IN", {
  timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric",
  hour: "numeric", minute: "2-digit", hour12: true,
}) + " IST";

const icsStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function buildInvite(p: { name: string; course: string; courseName?: string; when: Date; link: string; uid: number }) {
  const course = p.courseName || COURSE_NAMES[p.course] || "our course";
  const first = p.name.trim().split(/\s+/)[0] || "there";
  const when = istFormat(p.when);
  const end = new Date(p.when.getTime() + DEMO_MINUTES * 60_000);
  const subject = `Your free demo: ${course}, ${when}`;
  const text = [
    `Hi ${first},`,
    "",
    `Your free demo class for ${course} is confirmed.`,
    "",
    `When: ${when} (about ${DEMO_MINUTES} minutes)`,
    `Join: ${p.link}`,
    "",
    "Please join a few minutes early. Keep your questions ready, and reply to this email if you need to change the time.",
    "",
    "See you there,",
    "Kishan",
    "Widgetry Academy",
  ].join("\n");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Widgetry Academy//Demo//EN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:demo-${p.uid}@widgetryacademy.in`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(p.when)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:Free demo: ${course}`,
    `DESCRIPTION:Join: ${p.link}`,
    `URL:${p.link}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  return { subject, text, ics, when };
}
