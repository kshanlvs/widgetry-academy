/* ===== The shared course page (course.html): content from the catalog, enrol and pay through our server ===== */
import { watchAuthState, getCurrentUser } from "./auth.js";
import { JOBS_API } from "../jobs-api-url.js";
import { celebrate } from "./confetti.js";
import "./demo-dialog.js";
import { cardHtml, cardOfCourse, esc, fetchCourses, inr, istDate } from "./catalog.js";

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search).get("slug");
const SLUG = (q || (/\/([a-z0-9][a-z0-9-]*-course)(?:\.html)?$/.exec(location.pathname) || [])[1] || "").toLowerCase();
const wa = (window.WIDGETRY || {}).whatsapp || "";
const waHref = text => wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : "/contact.html";
const out = 'target="_blank" rel="noopener"';
const n = (c, w) => `${c} ${w}${c === 1 ? "" : "s"}`;
let course = null, sale = null, user = null, ready = false;

async function api(path, { method = "GET", body } = {}) {
  const headers = { "content-type": "application/json" }, u = getCurrentUser();
  if (u) headers.authorization = "Bearer " + await u.getIdToken();
  let r;
  try { r = await fetch(JOBS_API + path, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error("You seem to be offline. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((d.error || "That didn't work. Please try again.").replace(/^[a-zA-Z]+: /, "")), { status: r.status });
  return d;
}

function notFound(msg, retry) {
  document.title = "Course not found | Widgetry Academy";
  $("intro").innerHTML = `<h1>${retry ? "This page didn't load" : "We can't find that course"}</h1><p class="line">${esc(msg)}</p>`;
  $("details").innerHTML = ""; $("enrol").innerHTML = retry ? '<button class="btn" type="button" onclick="location.reload()">Try again</button>' : '<a class="btn" href="/#courses">See all courses</a>';
}

// ----- What the course is -----
function drawCourse() {
  const c = course, card = cardOfCourse(c);
  document.title = `${c.title} | Widgetry Academy`;
  document.querySelector('meta[name="description"]').content = c.tagline || `${c.title}: a live online course from Widgetry Academy.`;
  document.querySelector('meta[property="og:title"]').content = document.title;
  const canon = document.createElement("link"); canon.rel = "canonical"; canon.href = "https://widgetryacademy.in" + c.pagePath; document.head.append(canon);
  const ld = document.createElement("script"); ld.type = "application/ld+json";
  ld.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "Course", name: c.title, description: c.tagline || c.title, url: canon.href, teaches: c.tags, inLanguage: "en",
    provider: { "@type": "EducationalOrganization", "@id": "https://widgetryacademy.in/#org", name: "Widgetry Academy", url: "https://widgetryacademy.in/" },
    hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online", courseWorkload: `PT${Math.max(1, Math.round(c.sessions * c.sessionMinutes / 60))}H`, ...(c.live?.startsAt ? { startDate: c.live.startsAt } : {}), ...(c.mentor ? { instructor: { "@type": "Person", name: c.mentor.name } } : {}) },
    ...(card.price != null ? { offers: { "@type": "Offer", category: "Paid", price: card.price, priceCurrency: "INR", url: canon.href } } : {}) });
  document.head.append(ld);

  const state = { open: "Enrolling now", soon: "Dates announced soon", full: "This batch is full", closed: "Enrolment is closed" }[card.state];
  $("intro").innerHTML = `<span class="state${card.state === "open" ? "" : " wait"}">${esc(state)}</span><h1>${esc(c.title)}</h1>${c.tagline ? `<p class="line">${esc(c.tagline)}</p>` : ""}`;

  const parts = [];
  if (c.outcome) parts.push(`<section><h2>What you finish with</h2><p class="finish">${esc(c.outcome[0].toUpperCase() + c.outcome.slice(1))}</p></section>`);
  if (c.syllabus?.length) parts.push(`<section><h2>What you'll learn</h2><ol class="tree">${c.syllabus.map(s => `<li><b>${esc(s.t)}</b>${s.d ? `<span>${esc(s.d)}</span>` : ""}</li>`).join("")}</ol>${card.brochure ? `<a href="${esc(card.brochure)}" download>Download the syllabus (PDF)</a>` : ""}</section>`);
  else if (c.tags.length) parts.push(`<section><h2>What you'll learn</h2><ul class="chips">${c.tags.map(t => `<li>${esc(t)}</li>`).join("")}</ul>${card.brochure ? `<p><a href="${esc(card.brochure)}" download>Download the syllabus (PDF)</a></p>` : ""}</section>`);
  parts.push(`<section><h2>How the classes work</h2><ul class="tick">
    <li><b>Live and online</b><span>Join from home and ask questions as you go.</span></li>
    <li><b>${esc(n(c.sessions, "session"))}</b><span>${esc(c.metaLine || `About ${Math.round(c.sessionMinutes / 6) / 10} hours each`)}</span></li>
    ${c.runsBatches ? "<li><b>A small batch</b><span>We place you in one after you pay and tell you its dates.</span></li><li><b>A certificate you can prove</b><span>It carries an ID that anyone can <a href=\"/verify.html\">verify here</a>.</span></li>" : ""}
  </ul></section>`);
  if (c.mentor) parts.push(`<section><h2>Your mentor</h2><div class="mentor">${card.mentor.photo ? `<img src="${esc(card.mentor.photo)}" alt="" width="88" height="88">` : `<i aria-hidden="true">${esc(c.mentor.name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase())}</i>`}<div><b>${esc(c.mentor.name)}</b><span>${esc(c.mentor.line || "")}</span></div></div></section>`);
  const faq = [...(c.faq || []),
    { q: "How do I join the classes?", html: "After you pay, your class link and schedule appear in <a href=\"/pages/dashboard.html\">My courses</a>. Sign in with the same account you paid with." },
    { q: "Can I get a refund?", html: "Yes. You get a full refund if you cancel before the first session starts. If we cancel or move the batch, you choose a full refund or a seat in the next one. Read the <a href=\"/refund.html\">refund policy</a>." },
    { q: "I have another question", html: `<a href="${esc(waHref(`Hi! I have a question about ${c.title}.`))}" ${out}>Message us on WhatsApp</a> or use the <a href="/contact.html">contact page</a>. You can also <a href="/demo.html?course=${encodeURIComponent(c.key)}">book a free demo class</a>.` }];
  parts.push(`<section><h2 style="margin-bottom:18px">Questions</h2>${faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${f.html || esc(f.a)}</p></details>`).join("")}</section>`);
  $("details").innerHTML = parts.join("");
}

// ----- Enrol box -----
const box = html => { $("enrol").innerHTML = html; };
const priceHtml = w => `<div class="price"><b>${inr(w.earlyPrice ?? w.price)}</b>${w.earlyPrice ? `<s>${inr(w.price)}</s><span>Early-bird price${w.earlySeatsLeft != null ? `, ${n(w.earlySeatsLeft, "seat")} left` : ""}${w.earlyUntil ? `, until ${esc(istDate(w.earlyUntil))}` : ""}</span>` : ""}</div>`;
const facts = w => `<dl class="kv">${w.schedule || w.startsAt ? `<div><dt>Dates</dt><dd>${esc(w.schedule || istDate(w.startsAt) + " IST")}</dd></div>` : ""}<div><dt>Classes</dt><dd>${esc(n(course.sessions, "live session"))}, online</dd></div></dl>`;
const safe = '<ul class="safe"><li>Secure payment by Razorpay: UPI, cards or net banking</li><li>Full refund if you cancel before the first session</li><li>Receipt in My courses as soon as you pay</li></ul>';

function bar(w, label) {
  const show = !!w; $("bar").hidden = !show; document.body.classList.toggle("has-bar", show);
  if (show) { $("barPrice").textContent = inr(w.earlyPrice ?? w.price); $("barNote").textContent = w.earlyPrice ? "Early-bird price" : "One-time fee"; $("barBtn").textContent = label; }
}

function drawEnrol(problem) {
  const c = course; bar(null);
  if (c.kind === "listing" || problem?.status === 404) return box(`<h2>Coming soon</h2><p class="muted">We'll announce the dates and fee here. Message us to hear first.</p><a class="btn" href="${esc(waHref(`Hi! Please tell me when ${c.title} opens.`))}" ${out}>Tell me when it opens</a>`);
  if (problem) return box(`<h2>Enrolment didn't load</h2><p class="err">${esc(problem.message)}</p><button class="btn" type="button" id="again">Try again</button><a class="btn plain" href="${esc(waHref(`Hi! I'd like to join ${c.title}.`))}" ${out}>Ask us on WhatsApp</a>`), void ($("again").onclick = loadSale);
  const w = sale.workshop, mine = sale.mine;
  if (mine?.status === "confirmed") return box(`<h2>You're enrolled</h2>${facts(w)}
    <b>What happens next</b><ol class="next"><li>${c.runsBatches ? "We place you in a batch. Its dates appear in My courses." : "Your class dates are in My courses."}</li><li>${mine.meetingLink ? "Join from the button below when class starts." : "Your class link appears there before the first session."}</li><li>Come with your laptop ready, 5 minutes early.</li></ol>
    ${mine.meetingLink ? `<a class="btn" href="${esc(mine.meetingLink)}" ${out}>Join the live class</a><a class="btn plain" href="/pages/dashboard.html">Go to My courses</a>` : '<a class="btn" href="/pages/dashboard.html">Go to My courses</a>'}
    <p class="small muted">Paid ${inr(mine.amount)}${mine.paymentId ? `. Payment ID ${esc(mine.paymentId)}` : ""}. <a href="${esc(waHref(`Hi! I'm enrolled in ${c.title} and have a question.`))}" ${out}>Need help?</a></p>`);
  if (w.status === "draft") return box(`<h2>Enrolment opens soon</h2>${priceHtml(w)}${facts(w)}<p class="muted">Message us and we'll tell you the moment you can enrol.</p><a class="btn" href="${esc(waHref(`Hi! Please tell me when ${c.title} opens.`))}" ${out}>Tell me when it opens</a><a class="btn plain" href="/demo.html?course=${encodeURIComponent(c.key)}">Book a free demo class</a>`);
  if (w.status !== "open" || w.seatsLeft <= 0) return box(`<h2>${w.status === "open" ? "This batch is full" : "Enrolment is closed"}</h2>${facts(w)}<p class="muted">Want a seat in the next batch? We'll tell you when it opens.</p><a class="btn" href="${esc(waHref(`Hi! Please add me to the waiting list for ${c.title}.`))}" ${out}>Join the waiting list</a>`);

  const top = `${priceHtml(w)}${facts(w)}${w.seatsLeft <= 10 ? `<p class="small"><b>${n(w.seatsLeft, "seat")} left</b> in this batch.</p>` : ""}`;
  if (!sale.paymentsOpen) return bar(w, "Enrol"), box(`${top}<a class="btn" href="${esc(waHref(`Hi! I'd like to enrol in ${c.title}.`))}" ${out}>Enrol on WhatsApp</a>`);
  if (!user) return bar(w, "Enrol"), box(`${top}<a class="btn" href="/pages/login.html?next=${encodeURIComponent(c.pagePath + "#enrol")}">Sign in to enrol</a><p class="small muted">New here? Create a free account on the next page. You come straight back to pay.</p>${safe}`);
  bar(w, "Enrol");
  box(`${top}<form id="f" novalidate>
      <label for="eName">Your full name<input id="eName" autocomplete="name" maxlength="99" value="${esc(user.displayName || "")}"></label>
      <label for="ePhone">WhatsApp number<input id="ePhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="98765 43210"></label>
      <p class="err" id="eErr" role="alert" hidden></p>
      <button class="btn" id="ePay" type="submit">Pay ${inr(w.earlyPrice ?? w.price)} and enrol</button>
      <p class="small muted">Signed in as ${esc(user.email || "")}. Your course is added to this account.</p>
    </form>${safe}`);
  $("f").onsubmit = pay;
}

async function loadSale() {
  if (!course || !ready || course.kind === "listing") { if (course) drawEnrol(); return; }
  try { sale = await api("/workshops/" + SLUG); drawEnrol(); } catch (e) { drawEnrol(e); }
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, bad) => {
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = ok; s.onerror = () => bad(new Error("The payment window didn't open. Check your connection and try again.")); document.head.append(s);
  });
}

async function pay(e) {
  e.preventDefault();
  const btn = $("ePay"), label = btn.textContent, name = $("eName").value.trim(), phone = $("ePhone").value.trim();
  const fail = (m, f) => { $("eErr").textContent = m; $("eErr").hidden = false; btn.disabled = false; btn.textContent = label; f?.focus(); };
  $("eErr").hidden = true;
  if (name.length < 2) return fail("Enter your full name, as you want it on your certificate.", $("eName"));
  if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""))) return fail("Enter a 10-digit mobile number that uses WhatsApp.", $("ePhone"));
  btn.disabled = true; btn.textContent = "Opening payment…";
  try {
    await loadRazorpay();
    const o = await api(`/workshops/${SLUG}/enroll`, { method: "POST", body: { name, phone } });
    window.gtag && gtag("event", "begin_checkout", { course: course.title, value: o.amount / 100, currency: "INR" });
    const rzp = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill, theme: { color: "#0f6b56" },
      handler: async r => {
        bar(null); box('<h2>Confirming your payment</h2><p class="muted">This takes a few seconds. Please keep this page open.</p><div class="skel" style="height:80px"></div>');
        let ok = false;
        try { await api("/workshops/verify", { method: "POST", body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } }); ok = true; }
        catch { /* the payment webhook confirms it shortly */ }
        await loadSale();
        if (sale?.mine?.status === "confirmed") celebrate();
        if (!ok && sale?.mine?.status !== "confirmed") box(`<h2>Payment received, confirming</h2><p class="muted">Your bank has replied but we haven't confirmed it yet. Don't pay again. Refresh in a minute, or message us with payment ID <b>${esc(r.razorpay_payment_id)}</b>.</p><button class="btn" type="button" onclick="location.reload()">Refresh</button><a class="btn plain" href="${esc(waHref(`Hi! My payment ${r.razorpay_payment_id} for ${course.title} isn't confirmed yet.`))}" ${out}>Message us</a>`);
        $("enrol").scrollIntoView({ block: "center" });
      },
      modal: { ondismiss: () => { btn.disabled = false; btn.textContent = label; } },
    });
    rzp.on("payment.failed", r => fail((r?.error?.description || "The payment didn't go through.") + " You can try again."));
    rzp.open();
  } catch (x) { fail(x.message); }
}

// The bottom bar hides while the enrol box itself is on screen
new IntersectionObserver(([e]) => { $("bar").style.visibility = e.isIntersecting ? "hidden" : ""; }).observe($("enrol"));

watchAuthState(u => {
  user = u; ready = true;
  $("acct").textContent = u ? "My courses" : "Log in";
  $("acct").href = u ? "/pages/dashboard.html" : "/pages/login.html" + (course ? "?next=" + encodeURIComponent(course.pagePath) : "");
  loadSale();
});

if (!SLUG) notFound("Pick one from the list of courses.");
else try {
  course = (await api("/courses/" + SLUG)).course;
  if (course.kind === "flagship") location.replace(course.pagePath);
  else {
    drawCourse(); loadSale();
    const others = (await fetchCourses() || []).filter(c => c.slug !== SLUG && c.kind !== "listing").slice(0, 3);
    if (others.length) { $("otherList").innerHTML = others.map(c => cardHtml({ ...cardOfCourse(c), featured: false }, { compact: true })).join(""); $("other").hidden = false; }
  }
} catch (e) { e.status === 404 ? notFound("It may have been renamed or taken down. Pick one from the list of courses.") : notFound(e.message, true); }
