/* ===== Admin → Courses: add, edit, order and hide courses =====
   One form saves everything about a course: the catalog (content and how it runs in batches), its payment record
   (dates, fee, seats, class link) and a copy of the card in Firestore, which the Android app reads. */
import { cardHtml, cardOfCourse, esc, inr, istDate, slugOfLink } from "./catalog.js";

const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];
const ENROL = { draft: "Not open yet", open: "Open", closed: "Closed", done: "Finished" };
const toLocal = iso => iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).replace(" ", "T").slice(0, 16) : "";
const fromLocal = v => v ? new Date(v + ":00+05:30").toISOString() : null;
const isFlagshipDoc = d => /^flutter in 10 days$/i.test((d.title || "").trim());
export const slugify = t => {
  const base = t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-?course$/, "").slice(0, 32).replace(/-+$/, "");
  return base ? base + "-course" : "";
};

/**
 * api(path, opts), toast(msg, bad), ask(msg), openStudents(workshopId), newBatch(courseKey), onChange(courses)
 * store: { list(): [{id, ...card}], add(data): id, update(id, data) } for the Firestore copies
 */
export function courseManager(root, { api, toast, ask, store, openStudents, newBatch, onChange }) {
  let courses = [], workshops = [], docs = [], editing = null, dirty = false;
  const $ = s => root.querySelector(s);

  /** The saved card of a course. synced: it is a copy of the catalog already. */
  const docOf = c => docs.find(d => d.catalogKey === c.key) || docs.find(d => !d.catalogKey && (c.kind === "flagship" ? isFlagshipDoc(d) : slugOfLink(d.ctaLink) === c.slug));
  const wsOf = c => workshops.find(w => w.slug === c.slug) || null;

  async function load() {
    if (!courses.length) root.innerHTML = '<div class="skelrow"></div><div class="skelrow"></div><div class="skelrow"></div>';
    try {
      [courses, workshops, docs] = await Promise.all([api("/admin/courses").then(r => r.items), api("/admin/workshops").then(r => r.items), store.list().catch(() => [])]);
      // Cards from before the course manager keep their own wording and place until they are saved here
      courses.forEach(c => { const d = docOf(c); if (d && !d.catalogKey) Object.assign(c, overlay(d, c)); });
      onChange(courses, docs.filter(d => !courses.some(c => docOf(c) === d)));
      if (!editing) list();
    } catch (e) {
      root.innerHTML = `<p class="note">${esc(e.message === "Not found." ? "The server is still updating to the version with the course manager. Try again in a few minutes." : e.message)}</p><button class="btn" type="button" data-retry>Try again</button>`;
    }
  }

  function overlay(d, c) {
    const pick = (v, old) => v == null || v === "" ? old : v;
    return { shortTitle: pick(d.title, c.shortTitle), tagline: pick(d.tagline, c.tagline), outcome: pick(d.outcome, c.outcome), metaLine: pick(d.meta, c.metaLine), badge: pick(d.badge, c.badge),
      tags: d.tags?.length ? d.tags : c.tags, syllabus: c.syllabus.length ? c.syllabus : (d.steps || []).filter(s => s.t).map(s => ({ t: s.t, d: s.d || "" })),
      mentorName: pick(d.mentorName, c.mentorName), mentorLine: pick(d.mentorLine, c.mentorLine), mentorPhoto: pick(d.mentorPhoto, c.mentorPhoto),
      brochure: pick(d.brochure, c.brochure), sortOrder: c.kind === "flagship" ? c.sortOrder : pick(d.order, c.sortOrder), showOnSite: d.showOnSite === true && d.status !== "hidden", priceNote: c.kind === "flagship" ? pick(d.priceNote, c.priceNote) : c.priceNote };
  }

  // ---------- list ----------
  function list() {
    editing = null; dirty = false;
    const rows = [...courses].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    root.innerHTML = `
      <div class="cm-head"><p>Courses appear on the website and in the app in this order. A student who pays is added to the course and placed in a batch with a free seat.</p>
        <button class="btn" type="button" data-new>New course</button></div>
      <div class="cm-list">${rows.map((c, i) => row(c, i, rows.length)).join("") || '<p class="empty">No courses yet. Add your first one.</p>'}</div>`;
  }
  function row(c, i, n) {
    const w = wsOf(c), hidden = c.status === "hidden";
    const site = hidden ? ["c-hidden", "Hidden"] : c.showOnSite ? ["c-open", "On the website"] : ["c-soon", "Link only"];
    const enrol = c.kind === "flagship" ? (c.status === "soon" ? "Dates soon" : "Enrolment open") : c.kind === "listing" ? "Coming soon" : w ? { draft: "Opens soon", open: "Enrolment open", closed: "Enrolment closed", done: "Finished" }[w.status] : "No payment set up";
    return `<div class="cm-row" data-id="${c.id}">
      <div class="cm-move"><button type="button" data-up ${i ? "" : "disabled"} aria-label="Move ${esc(c.shortTitle)} up"></button><button type="button" data-down ${i < n - 1 ? "" : "disabled"} aria-label="Move ${esc(c.shortTitle)} down"></button></div>
      <div class="cm-name"><b>${esc(c.shortTitle)}</b><div class="cm-state"><span class="pill ${site[0]}">${site[1]}</span><span class="pill ${enrol === "Enrolment open" ? "c-open" : "c-soon"}">${esc(enrol)}</span></div></div>
      <div class="cm-fee">${c.kind === "flagship" ? '<b>Flagship</b><span class="small">Dates: Next batch</span>' : w ? `<b>${inr(w.earlyPrice || w.price)}</b><span class="small">${esc(w.schedule || (w.startsAt ? istDate(w.startsAt) : "No dates yet"))}</span>` : '<span class="small">No fee yet</span>'}</div>
      <div class="cm-num small">${c.kind === "listing" ? "" : `<b>${w ? w.enrolled : c.enrolled}</b> paid${w ? ` of ${w.seats} seats, ${inr(w.revenue)}` : ""}<br>${c.runsBatches ? `<b>${c.activeBatches}</b> active batch${c.activeBatches === 1 ? "" : "es"}${c.waiting ? `, <span class="cm-wait">${c.waiting} waiting</span>` : ""}` : "Runs without batches"}${w && w.status === "open" && !w.meetingLink ? '<br><span class="cm-wait">No class link yet</span>' : ""}`}</div>
      <div class="cm-acts"><button class="btn small-btn" type="button" data-edit>Edit</button>${w ? `<button class="btn ghost small-btn" type="button" data-people="${w.id}">Students</button>` : ""}${c.runsBatches && c.kind !== "listing" ? '<button class="btn ghost small-btn" type="button" data-batch>New batch</button>' : ""}${c.kind === "listing" ? "" : `<a class="btn ghost small-btn" href="${esc(c.pagePath)}" target="_blank" rel="noopener">View page</a>`}</div>
    </div>`;
  }

  // ---------- form ----------
  const val = v => esc(v ?? "");
  const faqRow = f => `<div class="faq-row"><label>Question<input data-q maxlength="200" value="${val(f.q)}"></label><label>Answer<textarea data-a rows="2" maxlength="1200">${val(f.a)}</textarea></label><button class="btn ghost small-btn" type="button" data-faqdel>Remove</button></div>`;

  function form(c, from) {
    editing = c || {}; dirty = false;
    const isNew = !c, x = c || { kind: "workshop", tags: [], syllabus: [], faq: [], status: "open", showOnSite: true, runsBatches: true, sessionCount: 2, sessionMin: 120, defaultDays: ["sat", "sun"], defaultStartTime: "11:00", autoAssign: true, sortOrder: Math.max(0, ...courses.map(o => o.sortOrder)) + 1, ...(from || {}) };
    const w = c ? wsOf(c) : null, flagship = x.kind === "flagship", d = c && docOf(c);
    const web = x.status === "hidden" ? "hidden" : x.showOnSite ? "listed" : "link";
    root.innerHTML = `<button class="crumb" type="button" data-back>All courses</button>
    <form class="ce" novalidate>
      <div class="ce-form">
        ${d && !d.catalogKey ? '<p class="note" style="margin:0">This card was made before the course manager. Its wording is filled in below and stays as it is until you save.</p>' : ""}
        <section class="ce-sec"><h2>The course</h2>
          <label>Course name<input name="title" maxlength="140" required value="${val(x.title)}" placeholder="Riverpod Crash Course"></label>
          ${isNew ? '<label>Page address<span class="linkname"><span>widgetryacademy.in/</span><input name="slug" maxlength="39" spellcheck="false" autocapitalize="none" placeholder="riverpod-crash-course"><span>.html</span></span><span class="hint">Made from the name. It must end in -course and can\'t change later.</span></label>' : ""}
          <label>One-line description<input name="tagline" maxlength="300" value="${val(x.tagline)}" placeholder="Learn state management with Riverpod in one weekend."></label>
          <label><span>Students finish with</span><input name="outcome" maxlength="400" value="${val(x.outcome)}" placeholder="a tested shopping app on your GitHub"></label>
          <div class="g2"><label><span>Topics <span class="opt">(separated by commas, first five show on the card)</span></span><input name="tags" value="${val(x.tags.join(", "))}" placeholder="Riverpod, Testing, Clean code"></label>
          <label><span>Label on the card <span class="opt">(optional)</span></span><input name="badge" maxlength="60" value="${val(x.badge)}" placeholder="New"></label></div>
          <label><span>Format line <span class="opt">(optional, made from the sessions below if empty)</span></span><input name="metaLine" maxlength="200" value="${val(x.metaLine)}" placeholder="2 live sessions, one weekend, 5 hours"></label>
        </section>

        ${flagship ? `<section class="ce-sec"><h2>Dates and fee</h2><p class="hint">Flutter in 10 Days keeps its own payment (full fee or two parts). Its dates are in Next batch.</p>
          <div class="g2"><label>Enrolment<select name="status"><option value="open"${x.status !== "soon" ? " selected" : ""}>Open</option><option value="soon"${x.status === "soon" ? " selected" : ""}>Dates soon</option></select></label><label>Note under the fee<input name="priceNote" maxlength="120" value="${val(x.priceNote)}"></label></div></section>`
        : `<section class="ce-sec"><h2>Dates and fee</h2>
          ${w ? "" : `<label class="chk"><input type="checkbox" name="sell" ${isNew && x.kind !== "listing" ? "checked" : ""}> Students can pay for this course online. Leave this off for a "Coming soon" card.</label>`}
          <div data-sale style="display:grid;gap:16px"${w || (isNew && x.kind !== "listing") ? "" : " hidden"}>
            <div class="g2"><label>Enrolment<select name="wStatus">${Object.entries(ENROL).map(([k, l]) => `<option value="${k}"${(w?.status || "draft") === k ? " selected" : ""}>${k === "draft" ? "Not open yet (page says opening soon)" : k === "open" ? "Open: people can pay" : l}</option>`).join("")}</select></label>
            <label><span>First session starts <span class="opt">(India time)</span></span><input name="startsAt" type="datetime-local" value="${toLocal(w?.startsAt)}"></label></div>
            <label><span>Dates as students see them</span><input name="schedule" maxlength="200" value="${val(w?.schedule)}" placeholder="Sat 9 and Sun 10 Jan, 11 AM to 1:30 PM"></label>
            <div class="g3"><label>Fee (₹)<input name="price" type="number" min="1" step="1" inputmode="numeric" value="${w?.price ?? ""}"></label><label>Early-bird fee (₹)<input name="earlyPrice" type="number" min="1" step="1" inputmode="numeric" value="${w?.earlyPrice ?? ""}" placeholder="Optional"></label><label>Total seats<input name="seats" type="number" min="1" step="1" inputmode="numeric" value="${w?.seats ?? 30}"></label></div>
            <div class="g2"><label>Early-bird seats<input name="earlySeats" type="number" min="1" step="1" inputmode="numeric" value="${w?.earlySeats ?? ""}" placeholder="Optional"></label><label>Early bird ends<input name="earlyUntil" type="datetime-local" value="${toLocal(w?.earlyUntil)}"></label></div>
            <label><span>Class link <span class="opt">(Google Meet or Zoom, shown only to students who paid)</span></span><input name="meetingLink" type="url" maxlength="500" value="${val(w?.meetingLink)}" placeholder="https://meet.google.com/..."></label>
          </div></section>`}

        <section class="ce-sec"><h2>Syllabus and questions</h2>
          <label><span>Syllabus <span class="opt">(one topic per line, then a dash and a short description)</span></span><textarea name="syllabus" rows="7" placeholder="Providers - How Riverpod shares state between screens&#10;Testing - Test your logic without a device">${val(x.syllabus.map(s => s.d ? `${s.t} - ${s.d}` : s.t).join("\n"))}</textarea></label>
          <label><span>Syllabus PDF <span class="opt">(optional path or https link)</span></span><input name="brochure" maxlength="300" value="${val(w?.brochure || x.brochure)}" placeholder="brochures/my-course.pdf"></label>
          <div data-faqs style="display:grid;gap:12px">${x.faq.map(faqRow).join("")}</div>
          <div><button class="btn ghost small-btn" type="button" data-faqadd>Add a question</button> <span class="hint">Joining, refunds and contact are answered on every page already.</span></div>
        </section>

        <section class="ce-sec"><h2>Mentor shown to students</h2><p class="hint">Each batch has its own mentor. Change that in Batches.</p>
          <div class="g2"><label>Name<input name="mentorName" maxlength="120" value="${val(x.mentorName)}" placeholder="Kishan Kumar Sharma"></label><label>Photo<input name="mentorPhoto" maxlength="300" value="${val(x.mentorPhoto)}" placeholder="shots/mentor-square.jpg"></label></div>
          <label>About the mentor<input name="mentorLine" maxlength="200" value="${val(x.mentorLine)}" placeholder="5+ years, Senior Software Engineer, Relevance Lab"></label>
        </section>

        <section class="ce-sec"><h2>Batches and certificates</h2>
          <label class="chk"><input type="checkbox" name="runsBatches" ${x.runsBatches ? "checked" : ""}> This course runs in batches, with attendance and certificates</label>
          <div data-batches style="display:grid;gap:16px"${x.runsBatches ? "" : " hidden"}>
            <label class="chk"><input type="checkbox" name="autoAssign" ${x.autoAssign ? "checked" : ""}> Place paid students in the next batch that has a free seat. If every batch is full they wait, and you get an email.</label>
            <div class="g3"><label>Sessions<input name="sessionCount" type="number" min="1" max="30" value="${x.sessionCount}"></label><label>Minutes each<input name="sessionMin" type="number" min="30" max="360" step="15" value="${x.sessionMin}"></label><label>Usual start time<input name="defaultStartTime" type="time" value="${val(x.defaultStartTime)}"></label></div>
            <fieldset class="days"><legend>Usual class days</legend>${DAYS.map(([k, l]) => `<label><input type="checkbox" name="defaultDays" value="${k}" ${x.defaultDays.includes(k) ? "checked" : ""}>${l}</label>`).join("")}</fieldset>
          </div>
          <div class="g2"><label><span>Short name <span class="opt">(cards, emails, lists)</span></span><input name="shortTitle" maxlength="80" value="${val(x.shortTitle)}" placeholder="Same as the course name"></label>
          <label><span>Name on the certificate</span><input name="certificateTitle" maxlength="160" value="${val(x.certificateTitle)}" placeholder="Same as the course name"></label></div>
          <p class="hint">Certificates already issued keep the name they were issued with.</p>
        </section>

        <section class="ce-sec"><h2>On the website</h2>
          <label>Visibility<select name="web"><option value="listed"${web === "listed" ? " selected" : ""}>Listed on the homepage and in the app</option><option value="link"${web === "link" ? " selected" : ""}>Only people with the link</option><option value="hidden"${web === "hidden" ? " selected" : ""}>Hidden: the page can't be opened</option></select><span class="hint">Hiding a course never removes its students, batches or certificates.</span></label>
        </section>

        <div class="ce-save"><p class="err" role="alert" hidden></p><button class="btn" type="submit">${isNew ? "Create course" : "Save changes"}</button><button class="btn ghost" type="button" data-back>Cancel</button></div>
      </div>
      <aside class="ce-prev" aria-label="Preview"><b>Card preview</b><div class="wcs" data-preview></div></aside>
    </form>`;
    const f = $("form");
    f.dataset.orderKeep = x.sortOrder;
    f.addEventListener("input", e => {
      dirty = true; f.querySelector(".ce-save .err").hidden = true;
      if (isNew && e.target.name === "title" && !f.slug.dataset.own) f.slug.value = slugify(f.title.value);
      if (e.target.name === "slug") f.slug.dataset.own = f.slug.value ? "1" : "";
      if (e.target.name === "sell") $("[data-sale]").hidden = !f.sell.checked;
      if (e.target.name === "runsBatches") $("[data-batches]").hidden = !f.runsBatches.checked;
      preview();
    });
    f.addEventListener("submit", save);
    if (isNew && x.title) f.slug.value = slugify(x.title);
    const own = from && slugOfLink(from.link); if (own) { f.slug.value = own; f.slug.dataset.own = "1"; }
    preview(); window.scrollTo(0, 0);
    if (isNew) f.title.focus({ preventScroll: true });
  }

  const int = v => v === "" || v == null ? null : Math.round(Number(v));
  function read() {
    const f = $("form"), v = n => f.elements[n] ? f.elements[n].value.trim() : "", on = n => !!f.elements[n]?.checked;
    const web = v("web"), old = editing.id ? editing : null;
    const content = {
      title: v("title"), shortTitle: v("shortTitle") || v("title").slice(0, 80), certificateTitle: v("certificateTitle") || v("title"),
      tagline: v("tagline"), outcome: v("outcome"), metaLine: v("metaLine"), badge: v("badge"), priceNote: f.elements.priceNote ? v("priceNote") : old?.priceNote ?? null,
      tags: v("tags").split(",").map(t => t.trim().slice(0, 40)).filter(Boolean).slice(0, 12),
      syllabus: v("syllabus").split("\n").map(l => l.trim()).filter(Boolean).slice(0, 40).map(l => { const m = l.split(/\s+[—–-]\s+/); return { t: m[0].slice(0, 120), d: m.slice(1).join(" - ").slice(0, 300) }; }),
      faq: [...f.querySelectorAll(".faq-row")].map(r => ({ q: r.querySelector("[data-q]").value.trim(), a: r.querySelector("[data-a]").value.trim() })).filter(r => r.q && r.a),
      mentorName: v("mentorName"), mentorLine: v("mentorLine"), mentorPhoto: v("mentorPhoto"), ctaLabel: old?.ctaLabel ?? null, brochure: v("brochure"),
      status: web === "hidden" ? "hidden" : f.elements.status ? v("status") : "open", showOnSite: web === "listed", sortOrder: Number(f.dataset.orderKeep),
      runsBatches: on("runsBatches"), autoAssign: on("autoAssign"), sessionCount: int(v("sessionCount")), sessionMin: int(v("sessionMin")), defaultStartTime: v("defaultStartTime"),
      defaultDays: [...f.querySelectorAll('[name="defaultDays"]:checked')].map(c => c.value),
    };
    const hasSale = !$("[data-sale]") ? false : !$("[data-sale]").hidden;
    const sale = hasSale ? { startsAt: fromLocal(v("startsAt")), schedule: v("schedule"), price: int(v("price")), earlyPrice: int(v("earlyPrice")), earlySeats: int(v("earlySeats")), earlyUntil: fromLocal(v("earlyUntil")), seats: int(v("seats")) ?? 30, meetingLink: v("meetingLink"), brochure: v("brochure"), status: v("wStatus") } : null;
    return { content, sale, slug: old ? old.slug : v("slug").toLowerCase() };
  }

  function preview() {
    const { content: c, sale: s, slug } = read(), flagship = editing.kind === "flagship";
    const live = s ? { price: s.price || 0, earlyPrice: s.earlyPrice, earlySeatsLeft: s.earlySeats, seatsLeft: s.seats, startsAt: s.startsAt, schedule: s.schedule } : null;
    $("[data-preview]").innerHTML = cardHtml({ ...cardOfCourse({ ...c, title: c.title || "Course name", shortTitle: c.shortTitle || "Course name", slug: slug || "new-course", kind: flagship ? "flagship" : s ? "workshop" : "listing", sessions: c.sessionCount, sessionMinutes: c.sessionMin,
      mentor: c.mentorName ? { name: c.mentorName, line: c.mentorLine, photo: c.mentorPhoto } : null, brochureUrl: c.brochure, pagePath: `/${slug}.html`, live, price: s?.price ?? null,
      enrolment: flagship ? (c.status === "soon" ? "soon" : "open") : s ? (s.status === "open" ? "open" : s.status === "draft" ? "soon" : "closed") : "soon" }), featured: false });
  }

  function problem({ content: c, sale: s, slug }) {
    if (c.title.length < 3) return ["title", "Enter the course name."];
    if (!editing.id && !/^[a-z0-9][a-z0-9-]{1,31}-course$/.test(slug)) return ["slug", "The page address can use small letters, numbers and dashes, and must end in -course."];
    if (c.runsBatches && !c.defaultDays.length) return ["defaultDays", "Choose at least one class day."];
    if (s) {
      if (!s.price) return ["price", "Enter the fee."];
      if (s.earlyPrice && s.earlyPrice >= s.price) return ["earlyPrice", "The early-bird fee must be lower than the fee."];
      if (s.status === "open" && !s.startsAt) return ["startsAt", "Set when the first session starts before you open enrolment."];
      if (s.meetingLink && !/^https:\/\//.test(s.meetingLink)) return ["meetingLink", "The class link must start with https://"];
    }
    return null;
  }

  /** The app reads course cards from Firestore, so each save writes the same content there. */
  async function mirror(c, content, sale, fromDoc) {
    const d = fromDoc || docOf(c), listed = content.showOnSite && content.status !== "hidden";
    if (!d && !listed) return;
    const soon = c.kind === "listing" || content.status === "soon";
    const data = { catalogKey: c.key, title: content.shortTitle, tagline: content.tagline, status: !listed ? "hidden" : soon ? "soon" : "open", showOnSite: true, badge: content.badge, flagship: c.kind === "flagship", order: content.sortOrder,
      meta: content.metaLine || (c.kind === "listing" ? "" : `${content.sessionCount} live session${content.sessionCount === 1 ? "" : "s"}, ${Math.round(content.sessionCount * content.sessionMin / 60)} hours`), tags: content.tags, steps: content.syllabus, outcome: content.outcome, mentorName: content.mentorName, mentorLine: content.mentorLine, mentorPhoto: content.mentorPhoto, brochure: content.brochure,
      ...(sale ? { price: sale.earlyPrice || sale.price, mrp: sale.earlyPrice ? sale.price : null, priceNote: sale.earlyPrice ? "Early-bird fee" : "One-time fee", showBatch: false, startDate: "" } : { priceNote: content.priceNote || "" }),
      ...(c.kind === "workshop" ? { cta: "See details & enrol", ctaLink: `${c.slug}.html` } : c.kind === "flagship" ? { showBatch: true } : {}) };
    if (d) { await store.update(d.id, data); Object.assign(d, data); }
    else docs.push({ id: await store.add({ cta2: "", cta2Link: "", cta: "", ctaLink: "", ...data }), ...data });
  }

  async function save(e) {
    e.preventDefault();
    const f = $("form"), btn = f.querySelector('.ce-save [type="submit"]'), err = f.querySelector(".ce-save .err"), data = read(), bad = problem(data);
    err.hidden = true;
    const fail = (m, field) => { err.textContent = m; err.hidden = false; const el = field && (f.elements[field]?.focus ? f.elements[field] : f.elements[field]?.[0]); el?.focus(); };
    if (bad) return fail(bad[1], bad[0]);
    const { content, sale, slug } = data, isNew = !editing.id, label = btn.textContent;
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      const mins = content.sessionCount * content.sessionMin;
      let c = editing, workshopId = isNew ? null : wsOf(editing)?.id ?? null;
      if (isNew) {
        const r = await api("/admin/courses", { method: "POST", body: { ...content, slug, kind: sale ? "workshop" : "listing", ...(sale ? { price: sale.price, seats: sale.seats, durationMin: mins } : {}) } });
        workshopId = r.workshopId; c = { id: r.id, key: r.slug, slug: r.slug, kind: sale ? "workshop" : "listing" };
        editing = { ...editing, ...c };   // if a later step fails, saving again updates this course instead of adding another
      } else {
        const r = await api("/admin/courses/" + c.id, { method: "PUT", body: { ...content, ...(sale && c.kind === "listing" ? { sell: true, price: sale.price, seats: sale.seats, durationMin: mins } : {}) } });
        workshopId = r.workshopId || workshopId; c = { ...c, kind: r.course.kind };
      }
      if (sale && workshopId) await api("/admin/workshops/" + workshopId, { method: "PUT", body: { title: content.title, durationMin: mins, ...sale } });
      let copied = true;
      try { await mirror(c, content, sale, editing.fromDoc); } catch (x) { copied = false; console.warn("card copy", x); }
      dirty = false; editing = null;
      toast(isNew ? `${content.shortTitle} is created.` : "Changes saved.");
      if (!copied) toast("The website is up to date, but the app's copy of this card didn't save. Open the course and save again.", true);
      await load(); window.scrollTo(0, 0);
    } catch (x) { fail(x.message.replace(/^[a-zA-Z]+: /, "")); btn.disabled = false; btn.textContent = label; }
  }

  async function move(id, dir) {
    const rows = [...courses].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id), i = rows.findIndex(c => c.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    try {
      for (const [k, c] of rows.entries()) if (c.sortOrder !== k + 1) {
        c.sortOrder = k + 1;
        await api("/admin/courses/" + c.id, { method: "PUT", body: c });
        const d = docOf(c); if (d) await store.update(d.id, { order: k + 1 }).then(() => { d.order = k + 1; }).catch(() => {});
      }
    } catch (x) { toast(x.message, true); }
    list();
    root.querySelector(`[data-id="${id}"] [data-${dir < 0 ? "up" : "down"}]:not(:disabled)`)?.focus();
  }

  const leave = async () => { if (dirty && !await ask("Leave without saving your changes?", "Leave")) return; list(); };
  root.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    const id = Number(b.closest("[data-id]")?.dataset.id), c = courses.find(x => x.id === id), d = b.dataset;
    if ("retry" in d) load(); else if ("new" in d) form(null); else if ("back" in d) leave();
    else if ("edit" in d) form(c); else if ("up" in d) move(id, -1); else if ("down" in d) move(id, 1);
    else if ("people" in d) openStudents(Number(d.people)); else if ("batch" in d) newBatch(c.key);
    else if ("faqadd" in d) { $("[data-faqs]").insertAdjacentHTML("beforeend", faqRow({})); $("[data-faqs]").lastElementChild.querySelector("input").focus(); dirty = true; }
    else if ("faqdel" in d) { b.closest(".faq-row").remove(); dirty = true; }
  });
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  return { load, get courses() { return courses; }, isDirty: () => dirty,
    /** Turns a website-only card into a full course: opens the form with its wording. */
    adopt(d) {
      form(null, { kind: d.status === "soon" ? "listing" : "workshop", title: d.title, shortTitle: d.title, tagline: d.tagline, outcome: d.outcome, metaLine: d.meta, badge: d.badge, tags: d.tags || [], syllabus: (d.steps || []).filter(s => s.t).map(s => ({ t: s.t, d: s.d || "" })), mentorName: d.mentorName, mentorLine: d.mentorLine, mentorPhoto: d.mentorPhoto, brochure: d.brochure, sortOrder: d.order || 50, link: d.ctaLink });
      editing.fromDoc = d;
    } };
}
