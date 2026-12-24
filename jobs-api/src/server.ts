import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./migrate.js";
import { reportPendingExternal } from "./play.js";
import { sendClassReminders } from "./classReminders.js";
import { sendJobReminders } from "./jobMail.js";
import { sendReminders } from "./mock.js";
import { remindPremiumEnding } from "./resume.js";
import { closePdfBrowser } from "./resumeDoc.js";

// A background error (a library retrying in the background, a forgotten await) is logged, never a crash that
// takes the whole API down for everyone.
process.on("unhandledRejection", e => console.error("[jobs-api] unhandled rejection:", e instanceof Error ? e.stack || e.message : e));

async function main() {
  if (process.env.MIGRATE_ON_START === "1") await migrate();
  const server = createApp().listen(config.port, () => console.log(`[jobs-api] listening on :${config.port}${config.allowDevAuth ? " (DEV AUTH ON)" : ""}`));
  // Google Play needs alternative-billing payments reported within 24 hours: retry any that failed
  const reporter = setInterval(() => { reportPendingExternal().catch(e => console.warn(`[play] retry failed: ${e?.message}`)); }, 10 * 60 * 1000);
  reporter.unref();
  // Mock interview reminders, about an hour before
  const reminders = setInterval(() => { sendReminders().catch(e => console.warn(`[mock] reminders failed: ${e?.message}`)); }, 5 * 60 * 1000);
  reminders.unref();
  // Resume Premium: a reminder 3 days before it ends
  const premium = setInterval(() => { remindPremiumEnding().catch(e => console.warn(`[resume] reminders failed: ${e?.message}`)); }, 60 * 60 * 1000);
  premium.unref();
  // Batch classes: email and push about an hour before, and a push when check-in opens
  const classes = setInterval(() => { sendClassReminders().catch(e => console.warn(`[classes] reminders failed: ${e?.message}`)); }, 5 * 60 * 1000);
  classes.unref();
  // Jobs: tell employers before a job closes, and the admin about jobs that have waited too long
  const jobs = setInterval(() => { sendJobReminders().catch(e => console.warn(`[jobs] reminders failed: ${e?.message}`)); }, 60 * 60 * 1000);
  jobs.unref();
  const stop = () => server.close(() => Promise.all([pool.end(), closePdfBrowser()]).finally(() => process.exit(0)));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
main().catch(e => { console.error(e); process.exit(1); });
