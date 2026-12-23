/* ===== Course cards: one place that decides what a course card says =====
   Content comes from the course catalog (Admin → Courses, served by GET /api/courses). Cards saved earlier in
   Firestore keep working: until such a card is saved again in Admin its own wording is used, and cards that have
   no course in the catalog are still listed. If the catalog can't be reached, the saved cards are used alone. */
import { JOBS_API } from "../jobs-api-url.js";

export const esc = t => { const d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML.replace(/"/g, "&quot;"); };
export const inr = n => "₹" + Number(n || 0).toLocaleString("en-IN");
export const istDate = iso => new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : "";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const local = u => (u || "").replace(/^https:\/\/widgetryacademy\.in\//, "/");
const okImg = u => /^(\/?[\w./-]+\.(jpg|jpeg|png|webp|svg)|https:\/\/\S+)$/i.test(u || "") ? u : "";
const okPdf = u => /^(\/?[\w./-]+\.pdf|https:\/\/\S+)$/i.test(u || "") ? u : "";
const okLink = u => /^(#[\w-]+|\/?[\w./-]+\.html([?#][\w=&%-]+)?|https:\/\/\S+)$/.test(u || "") ? u : "";
// "★ New · Crash course" → "New, crash course": the card has its own marks
const cleanBadge = b => (b || "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

/* The staging site shares Firestore with the live site. There, card copies made by the course manager stay in this
   browser, so testing a course never changes the live homepage or the Android app. */
export const TEST_SITE = /--[a-z0-9-]+\.web\.app$/.test(location.hostname) || !!window.WG_TEST_SITE;
const TEST_KEY = "wgTestCards";
const readTest = () => { try { return JSON.parse(localStorage.getItem(TEST_KEY) || "{}"); } catch { return {}; } };
export function saveTestCard(id, data) { const all = readTest(); all[id] = { ...all[id], ...data }; try { localStorage.setItem(TEST_KEY, JSON.stringify(all)); } catch { /* storage off: the live cards show */ } }
/** Saved cards ({id, ...card}) with this browser's test edits applied on the staging site; unchanged on the live site. */
export function withTestCards(docs) {
  if (!TEST_SITE) return docs;
  const test = readTest(), ids = new Set(docs.map(d => d.id));
  return [...docs.map(d => ({ ...d, ...test[d.id] })), ...Object.entries(test).filter(([id]) => !ids.has(id)).map(([id, d]) => ({ id, ...d }))];
}

/** Slug of the course page a saved card opens ("bloc-crash-course.html" → "bloc-crash-course"). */
export const slugOfLink = u => (/^\/?([a-z0-9][a-z0-9-]*-course)\.html$/.exec((u || "").trim()) || [])[1] || null;
const isFlagshipDoc = d => /^flutter in 10 days$/i.test((d.title || "").trim());

/** all: also courses that are reachable by link but not listed on the homepage. */
export async function fetchCourses({ all = false, timeout = 8000 } = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try { const r = await fetch(JOBS_API + "/courses", { signal: c.signal }); return r.ok ? (await r.json()).items.filter(c => all || c.onSite !== false) : null; }
  catch { return null; } finally { clearTimeout(t); }
}

/** A catalog course → what its card shows. */
export function cardOfCourse(c) {
  const l = c.live;
  let state = c.enrolment, when = "", note = c.priceNote || "";
  if (l) {
    const date = l.schedule || (l.startsAt ? "Starts " + istDate(l.startsAt) : "");
    if (state === "open" && l.seatsLeft <= 0) state = "full";
    when = state === "full" ? "This batch is full. Join the waiting list." : state === "open" ? (date || "Dates announced soon") : date && state === "soon" ? date + ". Enrolment opens soon." : "Dates announced soon";
    if (l.earlyPrice) note = "Early-bird price" + (l.earlySeatsLeft != null ? `, ${plural(l.earlySeatsLeft, "seat")} left` : "");
    else if (state === "open" && l.seatsLeft <= 10) note = `${plural(l.seatsLeft, "seat")} left in this batch`;
  }
  return {
    slug: c.slug, key: c.key, kind: c.kind, featured: c.kind === "flagship", title: c.shortTitle || c.title, tagline: c.tagline, outcome: c.outcome,
    meta: c.metaLine || (c.kind === "listing" ? "" : `${plural(c.sessions, "live session")}, ${Math.round(c.sessions * c.sessionMinutes / 60)} hours`),
    topics: c.tags || [], badge: cleanBadge(c.badge), state, when, price: l?.earlyPrice ?? c.price, was: l?.earlyPrice ? l.price : null, note,
    href: c.kind === "listing" ? "" : c.pagePath, cta: "", brochure: okPdf(local(c.brochureUrl)),
    mentor: c.mentor ? { name: c.mentor.name, line: c.mentor.line, photo: okImg(local(c.mentor.photo)) } : null,
  };
}

/** A card saved in Firestore. live: the matching catalog card, whose dates, price and enrolment always win. */
function cardOfDoc(d, live) {
  const soon = d.status === "soon";
  const base = live || { slug: slugOfLink(d.ctaLink) || (isFlagshipDoc(d) ? "flutter-in-10-days" : ""), key: null, state: soon ? "soon" : "open", when: d.startDate ? "Starts " + d.startDate : "", price: d.price ?? null, was: d.mrp ?? null, note: d.priceNote || "" };
  return {
    ...base, featured: isFlagshipDoc(d) || !!d.flagship, title: d.title, tagline: d.tagline || base.tagline, outcome: d.outcome || base.outcome, meta: d.meta || base.meta,
    topics: (d.tags || []).length ? d.tags : (d.steps || []).length ? d.steps.map(s => s.t) : base.topics || [], badge: cleanBadge(d.badge) || base.badge,
    state: soon ? "soon" : base.state, note: base.note || d.priceNote || "",
    href: soon && !live ? "" : live?.href || okLink(d.ctaLink) || "#register", cta: soon || live ? "" : d.cta || "",
    brochure: okPdf(d.brochure) || base.brochure,
    mentor: d.mentorName ? { name: d.mentorName, line: d.mentorLine, photo: okImg(d.mentorPhoto) } : base.mentor || null,
    order: d.order || 99,
  };
}

/** Catalog + saved cards → the list to show, flagship first, "coming soon" last. */
export function mergeCards(items, docs) {
  const saved = (docs || []).filter(d => d.showOnSite === true && d.title), out = [], used = new Set();
  (items || []).forEach((c, i) => {
    const card = cardOfCourse(c), listed = c.onSite !== false;
    // A saved card with catalogKey is only a copy of the catalog (the Android app reads it): the catalog's wording wins
    const old = saved.find(d => !used.has(d) && (d.catalogKey ? d.catalogKey === c.key : c.kind === "flagship" ? isFlagshipDoc(d) : slugOfLink(d.ctaLink) === c.slug));
    if (old) used.add(old);
    if (old && !old.catalogKey) { if (old.status !== "hidden") out.push(cardOfDoc(old, card)); }
    else if (listed) out.push({ ...card, order: i + 1 });
  });
  for (const d of saved) if (!used.has(d) && d.status !== "hidden" && !(items && d.catalogKey)) out.push(cardOfDoc(d, null));
  const rank = c => (c.featured ? 0 : c.state === "soon" && !c.href ? 2 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || (a.order || 99) - (b.order || 99)).map((c, i) => ({ ...c, featured: c.featured && i === 0 }));
}

const STATE = { open: "Enrolling now", soon: "Dates soon", full: "Batch full", closed: "Enrolment closed" };

/** One course card. The topics are drawn as a Flutter widget tree: each one builds on the one above it. */
export function cardHtml(c, { mine, compact } = {}) {
  const coming = c.state === "soon" && !c.href, enrolled = mine === "enrolled", booked = mine === "booked";
  const topics = (c.topics || []).slice(0, c.featured ? 6 : 5);
  const ext = u => /^https:/.test(u) ? ' target="_blank" rel="noopener"' : "";
  const cta = enrolled ? ["Go to my course", "/pages/dashboard.html"] : booked ? ["Pay the balance", "/pages/dashboard.html"]
    : [c.cta || (c.state === "open" ? "View course and enrol" : c.state === "full" ? "Join the waiting list" : "View course"), c.href];
  const label = enrolled ? "Enrolled" : booked ? "Seat booked" : coming ? "Coming soon" : STATE[c.state] || STATE.open;
  const initials = (c.mentor?.name || "").split(/\s+/).map(w => w[0] || "").join("").slice(0, 2).toUpperCase();
  return `<article class="crs-card wc${c.featured ? " wc-lead" : ""}${coming ? " soon" : ""}${enrolled || booked ? " is-mine" : ""}"${c.slug ? ` data-key="${esc(c.slug)}"` : ""} aria-label="${esc(c.title)}, ${esc(label.toLowerCase())}">
    <div class="wc-top">
      <div class="wc-tags"><span class="wc-state s-${enrolled || booked ? "mine" : coming ? "soon" : esc(c.state)}">${esc(label)}</span>${c.badge ? `<span class="wc-badge">${esc(c.badge)}</span>` : c.featured ? '<span class="wc-badge">Start here</span>' : ""}</div>
      ${topics.length ? `<ul class="wtree" aria-label="Topics">${topics.map((t, i) => `<li style="--d:${Math.min(i, 5)}">${esc(t)}</li>`).join("")}</ul>` : ""}
    </div>
    <div class="wc-body">
      <h3>${esc(c.title)}</h3>
      ${c.tagline ? `<p class="wc-line">${esc(c.tagline)}</p>` : ""}
      <dl class="wc-facts">
        ${c.meta ? `<div><dt>Format</dt><dd>${esc(c.meta)}</dd></div>` : ""}
        ${coming ? "" : c.slug === "flutter-in-10-days" ? !c.featured ? "" : '<div><dt>Next batch</dt><dd id="crsBatch">Dates announced soon</dd></div>' : c.when ? `<div><dt>Next batch</dt><dd>${esc(c.when)}</dd></div>` : ""}
        ${c.outcome && !compact ? `<div><dt>You finish with</dt><dd>${esc(cap(c.outcome))}</dd></div>` : ""}
        ${c.mentor && !compact ? `<div class="wc-mentor"><dt>Mentor</dt><dd>${c.mentor.photo ? `<img src="${esc(c.mentor.photo)}" alt="" width="36" height="36" loading="lazy">` : `<span class="wc-av" aria-hidden="true">${esc(initials)}</span>`}<span><b>${esc(c.mentor.name)}</b>${c.mentor.line ? `<small>${esc(c.mentor.line)}</small>` : ""}</span></dd></div>` : ""}
      </dl>
    </div>
    <div class="wc-foot">
      ${enrolled ? '<p class="wc-note">Your class link, schedule and receipts are in My courses.</p>' : booked ? '<p class="wc-note">Your seat is booked. Pay the balance before the course starts.</p>'
        : coming ? '<p class="wc-note">We\'ll announce the dates and fee here.</p>'
        : c.price != null ? `<div class="wc-price"><b>${inr(c.price)}</b>${c.was ? `<s>${inr(c.was)}</s>` : ""}${c.note ? `<span>${esc(c.note)}</span>` : ""}</div>` : ""}
      <div class="wc-acts">
        ${coming ? "" : `<a class="btn" href="${esc(cta[1])}"${ext(cta[1])}>${esc(cta[0])}</a>`}
        ${(enrolled || booked) && c.href ? `<a class="wc-link" href="${esc(c.href)}">Course details</a>` : c.brochure ? `<a class="wc-link" href="${esc(c.brochure)}" download>Syllabus (PDF)</a>` : ""}
      </div>
    </div>
  </article>`;
}

/** Fills a course <select> from the catalog, keeping the page's own options when the catalog can't be reached. */
export async function fillCourseSelect(sel, { extra = [], first = null } = {}) {
  const items = await fetchCourses();
  if (!items?.length) return null;
  const keep = sel.value, opts = items.filter(c => c.kind !== "listing");
  const extras = [...sel.options].filter(o => extra.includes(o.value));
  sel.replaceChildren(...(first ? [first] : []), ...opts.map(c => new Option(c.shortTitle, c.key)), ...extras);
  if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
  return Object.fromEntries(opts.map(c => [c.key, c.shortTitle]));
}
