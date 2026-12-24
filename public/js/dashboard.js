/* ===== Student dashboard: what's next, batch, courses, skill tests, certificates and receipts ===== */
import { api, logout, requireUser } from "./auth.js";
import { progressHtml, sessionDotsHtml } from "./batch-ui.js";
import { badgeSVG } from "./exam-badge.js";
import { esc, fetchCourses, inr } from "./catalog.js";
import "./demo-dialog.js";
try { localStorage.setItem("wa_area", "student"); } catch { /* storage is off */ }   // the plain homepage opens this page next time

const $ = id => document.getElementById(id);
const IST = { timeZone: "Asia/Kolkata" };
const day = iso => iso ? new Date(iso).toLocaleDateString("en-IN", { ...IST, day: "numeric", month: "short", year: "numeric" }) : "";
const dayTime = iso => iso ? new Date(iso).toLocaleString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
const n = (c, w) => `${c} ${w}${c === 1 ? "" : "s"}`;
// Links from the server are site paths ("/bloc-crash-course.html") or https addresses; nothing else is used as a link
const safeUrl = u => typeof u === "string" && (/^https:\/\//i.test(u) || /^\/(?![/\\])/.test(u)) ? u : null;
const out = 'target="_blank" rel="noopener"';
const toast = m => { const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 5000); };

// null = not loaded yet, false = couldn't load
const S = { batches: null, courses: null, orders: null, levels: null, mine: null, certs: null, demos: null, catalog: null, attemptsPerDay: 3 };

// ---------- what to do next: one clear step, most urgent first ----------
function nextStep() {
  const now = Date.now(), batches = S.batches || [], courses = S.courses || [];
  const active = batches.filter(b => b.status !== "cancelled");
  const cls = active.flatMap(b => b.sessions.map(s => ({ ...s, b }))).filter(s => s.startsAt && s.myAttendance == null && s.state !== "cancelled" && +new Date(s.startsAt) + (3 * 3600e3) >= now)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];
  if (cls && (cls.checkinOpen || +new Date(cls.startsAt) - now < 864e5)) {
    const meet = safeUrl(cls.b.meetingLink);
    return { when: cls.checkinOpen ? "Check-in is open" : dayTime(cls.startsAt), title: `Session ${cls.no} of ${cls.b.title}`, text: cls.checkinOpen ? "Join the class, then enter your mentor's code below to mark your attendance." : "Have your laptop ready and join 5 minutes early.", main: meet ? ["Join class", meet, out] : null };
  }
  const due = courses.find(c => c.status === "booked");
  if (due) return { title: `Pay the balance for ${due.title}`, text: "Your seat is booked. Pay the rest before the course starts to keep it.", main: ["Pay balance", due.kind === "flagship" ? "/?home=1#fees" : safeUrl(due.webPath) || "/#fees"] };
  const demo = (S.demos || []).find(d => d.status === "booked" && d.scheduledAt && +new Date(d.scheduledAt) + 3600e3 > now);
  if (demo) return { when: dayTime(demo.scheduledAt), title: `Your free demo of ${demo.courseName}`, text: "Bring your questions. It's live and there's nothing to prepare.", main: safeUrl(demo.meetingLink) ? ["Join demo", demo.meetingLink, out] : null };
  if (cls) return { when: dayTime(cls.startsAt), title: `Next class: session ${cls.no} of ${cls.b.title}`, text: "While you wait, test what you know so far.", main: ["Take a skill test", "#tests"], alt: safeUrl(cls.b.meetingLink) ? ["Class link", cls.b.meetingLink, out] : null };
  const wait = waiting()[0];
  if (wait) return { title: `You're in. We're arranging your ${wait.title} batch`, text: "We'll add you to a batch and its dates will show here. Until then, see how much you already know.", main: ["Take a skill test", "#tests"] };
  const reg = courses.find(c => c.status === "registered");
  if (reg) return { title: `Finish joining ${reg.title}`, text: "You've registered. Pay the fee to confirm your seat, or try a free demo class first.", main: ["Complete payment", reg.kind === "flagship" ? "/?home=1#fees" : safeUrl(reg.webPath) || "/#fees"], alt: ["Book a free demo", "/demo.html"] };
  if (!courses.some(c => c.status === "enrolled")) return { title: "Find out where you stand", text: "Take a free 15-question Flutter test, or join a live demo class and ask us which course fits you.", main: ["Take a skill test", "#tests"], alt: ["Book a free demo", "/demo.html"] };
  return { title: "Keep building", text: "You're up to date with your classes. Take a skill test, or pick your next course.", main: ["Take a skill test", "#tests"], alt: ["See courses", "/?home=1#courses"] };
}
/** Enrolled courses that run in batches where this student has no batch yet. */
function waiting() {
  if (!S.catalog || !S.batches) return [];
  return (S.courses || []).filter(c => { const k = c.status === "enrolled" && S.catalog.find(x => x.slug === c.slug); return k && k.runsBatches && !S.batches.some(b => b.course === k.key && b.status !== "cancelled"); });
}
const btn = (l, cls = "") => l ? `<a class="btn ${cls}" href="${esc(l[1])}" ${l[2] || ""}>${esc(l[0])}</a>` : "";
function drawNext() {
  if (S.batches === null || S.courses === null || S.demos === null || S.catalog === null) return;
  const s = nextStep();
  $("next").innerHTML = `${s.when ? `<span class="when">${esc(s.when)}</span>` : ""}<h2>${esc(s.title)}</h2><p>${esc(s.text)}</p>${s.main || s.alt ? `<div class="go">${btn(s.main)}${btn(s.alt, "ghost")}</div>` : ""}`;
}

// ---------- progress ----------
function drawProgress() {
  if ([S.batches, S.courses, S.mine, S.certs].includes(null)) return;
  const joined = (S.courses || []).some(c => ["enrolled", "booked"].includes(c.status)), attended = (S.batches || []).reduce((t, b) => t + b.attendance.attended, 0);
  const badge = (S.mine?.badges || []).length, cert = (S.certs || []).filter(c => c.status === "valid").length;
  const steps = [
    ["Join a course", joined, '<a href="/?home=1#courses">See courses</a>', "Done"],
    ["Attend a live class", attended > 0, joined ? "<span>Your first class is coming up</span>" : "<span>Opens when you join a course</span>", `${attended} class${attended === 1 ? "" : "es"} attended`],
    ["Pass a skill test", badge > 0, '<a href="#tests">Choose a test</a>', n(badge, "badge") + " earned"],
    ["Earn your certificate", cert > 0, "<span>Attend every session and finish your project</span>", n(cert, "certificate")],
  ];
  const done = steps.filter(s => s[1]).length;
  $("progress").innerHTML = `<p class="count">${done} of ${steps.length} steps done</p><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Your progress"><i style="width:${done / steps.length * 100}%"></i></div>
    <ol class="steps">${steps.map(([t, ok, todo, did]) => `<li class="${ok ? "done" : ""}">${ok ? "<i></i>" : ""}<b>${t}</b>${ok ? `<span>${esc(did)}</span>` : todo}</li>`).join("")}</ol>`;
}

// ---------- batches ----------
function drawBatches() {
  const list = S.batches || [];
  $("batch-section").hidden = !list.length;
  $("batches").innerHTML = list.map(b => {
    const open = b.sessions.find(x => x.checkinOpen), meet = safeUrl(b.meetingLink);
    return `<article class="bt-card">
      <div class="bt-head"><div><h3>${esc(b.title)}</h3><div class="bt-meta"><span>Mentor: ${esc(b.mentorName || "to be assigned")}</span>${b.status === "cancelled" ? '<span class="bt-warn">This batch is cancelled</span>' : ""}</div></div>
        <span class="bt-pill ${b.attendance.missed > b.attendance.attended ? "bad" : ""}">Attended ${b.attendance.attended}${b.attendance.missed ? `, missed ${b.attendance.missed}` : ""}</span></div>
      ${open ? `<form class="checkin" data-batch="${b.id}" data-session="${open.id}"><label for="code-${b.id}">Check in to session ${open.no}</label><p>Enter the 6-digit code your mentor shows in class.</p>
        <div><input id="code-${b.id}" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required><button class="btn" type="submit">Check in</button></div><p class="msg" role="status" aria-live="polite"></p></form>` : ""}
      ${progressHtml(b.progress, b.sessions.length)}
      ${meet ? `<div><a class="btn small" href="${esc(meet)}" ${out}>Join class</a></div>` : ""}
      ${sessionDotsHtml(b.sessions)}
      <p class="cert-line">For your certificate: attend all ${b.sessions.length} sessions, finish the practice tasks and complete demo day.</p>
    </article>`;
  }).join("");
}
$("batches").addEventListener("submit", async e => {
  const f = e.target.closest(".checkin"); if (!f) return;
  e.preventDefault();
  const msg = f.querySelector(".msg"), b = f.querySelector("button"), code = f.code.value.trim();
  if (!/^\d{6}$/.test(code)) { msg.textContent = "Enter all 6 digits."; return f.code.focus(); }
  b.disabled = true; msg.textContent = "";
  try {
    const d = await api(`/me/batches/${f.dataset.batch}/sessions/${f.dataset.session}/checkin`, { method: "POST", body: { code } });
    toast(d.status === "late" ? "Checked in. You are marked late." : "You're checked in. Enjoy the class!");
    await loadBatches();
  } catch (x) { msg.textContent = x.message; b.disabled = false; }
});

// ---------- courses and orders ----------
const COURSE_STATUS = { enrolled: ["ok", "Enrolled"], booked: ["warn", "Seat booked, balance due"], registered: ["warn", "Registered, not paid yet"], refunded: ["", "Refunded"] };
const ORDER_STATUS = { paid: ["ok", "Paid"], refunded: ["", "Refunded"], refund_pending: ["warn", "Refund on its way"] };
const pill = (map, s) => { const [c, l] = map[s] || ["", s]; return `<span class="pill ${c}">${esc(l)}</span>`; };
function drawCourses() {
  const el = $("courses"); el.removeAttribute("aria-busy");
  if (!S.courses.length) { el.innerHTML = '<div class="empty" style="grid-column:1/-1"><b>Your courses will show here</b>Pick a live weekend course, or try a free demo class first.<br><a class="btn small" href="/?home=1#courses">See courses</a></div>'; return; }
  const wait = new Set(waiting().map(c => c.slug));
  el.innerHTML = S.courses.map(c => {
    const page = safeUrl(c.webPath), brochure = safeUrl(c.brochureUrl), meet = safeUrl(c.meetingLink), unpaid = ["registered", "booked"].includes(c.status), payAt = c.kind === "flagship" ? "/?home=1#fees" : page;
    return `<article class="course">${pill(COURSE_STATUS, c.status)}<h3>${esc(c.title)}</h3>
      <dl>${c.schedule ? `<div>${esc(c.schedule)}</div>` : c.startsAt ? `<div>Starts ${esc(dayTime(c.startsAt))}</div>` : ""}${c.amountPaid ? `<div>Paid ${inr(c.amountPaid)}</div>` : ""}${wait.has(c.slug) ? "<div>We're arranging your batch</div>" : ""}</dl>
      <div class="acts">${meet ? `<a class="btn small" href="${esc(meet)}" ${out}>Join class</a>` : ""}${unpaid && payAt ? `<a class="btn small" href="${esc(payAt)}">${c.status === "booked" ? "Pay balance" : "Complete payment"}</a>` : ""}${page && !unpaid ? `<a class="btn small ghost" href="${esc(page)}">Course page</a>` : ""}${brochure ? `<a class="btn small ghost" href="${esc(brochure)}" ${out}>Syllabus</a>` : ""}</div></article>`;
  }).join("");
}
function drawOrders() {
  const el = $("orders"), o = S.orders; el.removeAttribute("aria-busy");
  $("orderSum").hidden = !o.length;
  if (!o.length) { el.innerHTML = '<div class="empty"><b>No orders yet</b>Everything you buy shows up here with its receipt.</div>'; return; }
  $("orderSum").textContent = `${n(o.length, "order")}, ${inr(o.filter(x => x.status === "paid").reduce((t, x) => t + x.amount, 0))} paid in total.`;
  el.innerHTML = `<div class="rows">${o.map(x => `<div class="rowi"><div><b>${esc(x.title)}</b><span>${esc(x.item)}, ${esc(day(x.paidAt))}</span></div><div class="amt">${inr(x.amount)}${pill(ORDER_STATUS, x.status)}</div><a class="btn small ghost" href="receipt.html?id=${encodeURIComponent(x.id)}">Receipt</a></div>`).join("")}</div>`;
}

// ---------- skill tests ----------
function drawExams() {
  if (S.levels === null || S.mine === null) return;
  const el = $("exams"); el.removeAttribute("aria-busy");
  if (!S.levels) { el.innerHTML = '<div class="empty" style="grid-column:1/-1"><b>The tests didn\'t load</b>You can still open them from the Exam Center.<br><a class="btn small" href="/exam.html">Open the Exam Center</a></div>'; return; }
  const mine = S.mine || { badges: [], attempts: [] }, reco = S.levels.find(l => !mine.badges.some(b => b.level === l.id))?.id;
  const FOR = { junior: "Up to 2 years of Flutter", mid: "2 to 5 years", senior: "5 years or more" };
  el.innerHTML = S.levels.map(l => {
    const b = mine.badges.find(x => x.level === l.id), tries = mine.attempts.filter(a => a.level === l.id), best = Math.max(b?.score ?? 0, ...tries.map(a => a.score), 0);
    const left = Math.max(0, S.attemptsPerDay - tries.filter(a => Date.now() - new Date(a.at) < 864e5).length);
    const url = `/exam.html?level=${encodeURIComponent(l.id)}`;
    return `<article class="exam${l.id === reco ? " reco" : ""}"><div class="bdg">${badgeSVG(l.id, { size: 76, locked: !b, ...(b ? { score: b.score, distinction: b.distinction } : {}) })}</div>
      <h3>${esc(l.name)}</h3><p>${esc(FOR[l.id] || "")}<br>${l.questions} questions, ${l.minutes} minutes</p>
      ${tries.length || b ? `<div><div class="bar" role="img" aria-label="Best score ${best}%, ${l.pass}% needed to pass"><i style="width:${best}%"></i><b style="left:${l.pass}%"></b></div><p style="margin-top:8px">Best ${best}%, pass mark ${l.pass}%</p></div>` : `<p>Pass mark ${l.pass}%</p>`}
      ${left ? `<a class="btn small${b || l.id !== reco ? " ghost" : ""}" href="${url}">${b ? "Beat your score" : tries.length ? "Try again" : "Start test"}</a>` : '<p><b>Try again tomorrow.</b> You\'ve used today\'s attempts.</p>'}
      ${b ? `<a class="lk" href="/badge.html?id=${encodeURIComponent(b.id)}">View and share badge</a>` : ""}</article>`;
  }).join("");
}

// ---------- certificates and demo ----------
function drawCerts() {
  const list = S.certs || []; $("cert-section").hidden = !list.length;
  $("certs").innerHTML = list.map(c => `<div class="rowi"><div><b>${esc(c.course)}</b><span>${esc(c.id)}, issued ${esc(day(c.issuedAt))}</span></div><div></div>${c.status === "valid" ? `<div class="acts"><button class="btn small" type="button" data-pdf="${esc(c.pdfPath)}" data-id="${esc(c.id)}">Download</button><a class="btn small ghost" href="/verify.html?id=${encodeURIComponent(c.id)}">Share link</a></div>` : '<span class="pill">Revoked</span>'}</div>`).join("");
}
$("certs").addEventListener("click", async e => {
  const b = e.target.closest("[data-pdf]"); if (!b) return;
  b.disabled = true; b.textContent = "Preparing…";
  try {
    const url = URL.createObjectURL(await (await api(b.dataset.pdf, { raw: true })).blob()), a = document.createElement("a");
    a.href = url; a.download = `Widgetry-Certificate-${b.dataset.id}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (x) { toast(x.message); }
  b.disabled = false; b.textContent = "Download";
});
function drawDemo() {
  const d = (S.demos || []).find(x => x.status === "booked" && (!x.scheduledAt || +new Date(x.scheduledAt) + 3600e3 > Date.now()));
  if (!d) return;
  $("demoBody").innerHTML = d.scheduledAt ? `<p><b>${esc(d.courseName)}</b><br>${esc(dayTime(d.scheduledAt))}</p>${safeUrl(d.meetingLink) ? `<a class="btn small" href="${esc(d.meetingLink)}" ${out}>Join demo</a>` : "<p>The link appears here before the demo.</p>"}`
    : `<p><b>Request received</b><br>${esc(d.courseName)}${d.preferredTime ? `, ${esc(d.preferredTime.toLowerCase())}` : ""}. We'll confirm your time on WhatsApp and show it here.</p>`;
}

// ---------- loading ----------
const all = () => { drawNext(); drawProgress(); };
const quiet = p => p.catch(e => { console.warn(e.message); return false; });
async function loadBatches() { const d = await quiet(api("/me/batches")); S.batches = d ? d.batches || [] : false; drawBatches(); if (S.courses) drawCourses(); all(); }
async function loadPurchases() {
  try { const d = await api("/me/purchases"); S.courses = d.courses || []; S.orders = d.orders || []; drawCourses(); drawOrders(); }
  catch (e) {
    S.courses = false; const h = `<div class="empty" style="grid-column:1/-1"><b>This didn't load</b>${esc(e.message)} Your purchases are safe.<br><button class="btn small" type="button" data-retry>Try again</button></div>`;
    $("courses").innerHTML = h; $("orders").innerHTML = h;
  }
  all();
}
async function loadDemos() { const d = await quiet(api("/me/demos")); S.demos = d ? d.demos : false; drawDemo(); all(); }
document.addEventListener("click", e => { if (e.target.closest("[data-retry]")) loadPurchases(); });
document.addEventListener("demo-booked", loadDemos);
$("logoutBtn").onclick = async e => { e.target.disabled = true; try { await logout(); } catch { e.target.disabled = false; toast("You're still logged in. Check your connection and try again."); } };

const user = await requireUser();
$("userName").textContent = (user.displayName || "").trim().split(/\s+/)[0] || "there";
$("userEmail").textContent = user.email || "";
fetchCourses({ all: true }).then(c => { S.catalog = c || false; if (S.courses) drawCourses(); all(); });
loadPurchases(); loadBatches(); loadDemos();
quiet(api("/exam/levels")).then(d => { S.levels = d ? d.levels : false; if (d) S.attemptsPerDay = d.attemptsPerDay; drawExams(); });
quiet(api("/exam/mine")).then(d => { S.mine = d; drawExams(); all(); });
quiet(api("/me/certificates")).then(d => { S.certs = d ? d.certificates : false; drawCerts(); all(); });
// Mentors get a shortcut to edit their mentor profile
quiet(api("/mentor/me")).then(d => { if (d?.application) $("mentorBtn").hidden = false; });
