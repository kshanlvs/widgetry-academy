/* ===== Book a free demo from any page =====
   Import this module and every link to demo.html opens a short form in place: name, WhatsApp number, course and time.
   Links still work as normal pages without JavaScript, or when opened in a new tab. */
import { api, getCurrentUser, onAuthReady } from "./auth.js";
import { fillCourseSelect } from "./catalog.js";

const TIMES = ["Weekday evening", "Weekend morning", "Weekend afternoon"];
const wa = (window.WIDGETRY || {}).whatsapp || "";
let dlg = null, time = "";
const $ = s => dlg.querySelector(s);
const remember = { get() { try { return JSON.parse(localStorage.getItem("wgDemo") || "{}"); } catch { return {}; } }, set(v) { try { localStorage.setItem("wgDemo", JSON.stringify(v)); } catch { /* private window */ } } };
/** 10 digits of an Indian mobile, whatever way it was typed; other countries need their code. */
export const cleanPhone = v => { const d = v.replace(/\D/g, ""), m = /^(?:0|91)?([6-9]\d{9})$/.exec(d); return m ? "91" + m[1] : /^\s*\+/.test(v) && d.length >= 10 && d.length <= 15 ? d : null; };

const CSS = `.dd{border:0;padding:0;border-radius:18px;width:min(460px,calc(100% - 24px));max-height:calc(100dvh - 24px);background:var(--surface,#fff);color:var(--ink,#0e1f1a);font:16px/1.5 var(--body,"DM Sans",system-ui,sans-serif);box-shadow:0 40px 90px -30px rgba(4,19,14,.7)}
.dd::backdrop{background:rgba(6,24,19,.6)}
.dd form,.dd .dd-ok{padding:24px;display:grid;gap:16px;position:relative}
.dd h2{font-family:var(--display,"Unbounded",sans-serif);font-size:21px;line-height:1.25;letter-spacing:-.02em;margin:0;padding-right:44px;color:inherit}
.dd p{margin:0}.dd .dd-sub{color:var(--muted,#56695f);margin-top:-8px}
.dd form label,.dd legend{color:inherit}.dd form{background:none;border:0;border-radius:0}
.dd label{display:grid;gap:6px;font-weight:600;font-size:15px}
.dd input,.dd select{font:inherit;font-weight:400;font-size:17px;width:100%;min-height:50px;padding:10px 13px;border:1.5px solid #b4c4bc;border-radius:10px;background:var(--surface,#fff);color:var(--ink,#0e1f1a);box-sizing:border-box}
.dd fieldset{border:0;margin:0;padding:0}.dd legend{padding:0;font-weight:600;font-size:15px;margin-bottom:8px}
.dd .dd-t{display:flex;flex-wrap:wrap;gap:8px}
.dd .dd-t button{font:inherit;font-size:15px;padding:9px 14px;min-height:44px;border-radius:9px;border:1.5px solid #b4c4bc;background:none;color:inherit;cursor:pointer}
.dd .dd-t button[aria-pressed=true]{background:var(--accent,#0f6b56);border-color:var(--accent,#0f6b56);color:var(--accent-ink,#fff);font-weight:600}
.dd .dd-go{font:inherit;font-weight:700;font-size:17px;min-height:52px;border:0;border-radius:10px;background:var(--accent,#0f6b56);color:var(--accent-ink,#fff);cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}
.dd .dd-go:disabled{opacity:.65;cursor:wait}
.dd .dd-x{position:absolute;right:14px;top:14px;width:44px;height:44px;border:0;background:none;color:inherit;font-size:22px;cursor:pointer;border-radius:10px}
.dd .dd-err{color:var(--bad,#b3372f);font-weight:600}.dd .dd-fine{font-size:14px;color:var(--muted,#56695f)}
.dd .dd-link{font:inherit;font-weight:600;background:none;border:0;color:var(--accent,#0f6b56);text-decoration:underline;text-underline-offset:3px;cursor:pointer;min-height:44px}
.dd :focus-visible{outline:3px solid #f2a900;outline-offset:2px}.dd [hidden]{display:none!important}`;

function build() {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  dlg = document.createElement("dialog"); dlg.className = "dd"; dlg.setAttribute("aria-labelledby", "ddTitle");
  dlg.innerHTML = `<form novalidate>
      <button class="dd-x" type="button" data-x aria-label="Close">✕</button>
      <h2 id="ddTitle">Book a free demo class</h2>
      <p class="dd-sub">Live online, no payment. We confirm your time on WhatsApp.</p>
      <label>Your name<input name="name" autocomplete="name" maxlength="60"></label>
      <label>WhatsApp number<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="18" placeholder="98765 43210"></label>
      <label>Course<select name="course"><option value="flutter-10-days">Flutter in 10 Days</option><option value="bloc-crash-course">Bloc Crash Course</option><option value="flutter-clean-architecture">Flutter, Bloc &amp; Clean Architecture</option></select></label>
      <fieldset><legend>Best time for you</legend><div class="dd-t">${TIMES.map(t => `<button type="button" aria-pressed="false" data-time="${t}">${t}</button>`).join("")}</div></fieldset>
      <p class="dd-err" role="alert" hidden></p>
      <button class="dd-go" type="submit">Book my free demo</button>
      <p class="dd-fine">We use your number only to arrange the demo.</p>
    </form>
    <div class="dd-ok" hidden><button class="dd-x" type="button" data-x aria-label="Close">✕</button><h2 tabindex="-1">Your demo request is in</h2><p data-msg></p><a class="dd-go" data-wa target="_blank" rel="noopener">Say hi on WhatsApp</a><button class="dd-link" type="button" data-x>Done</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest("[data-x]")) return dlg.close();
    const t = e.target.closest("[data-time]"); if (!t) return;
    const on = t.getAttribute("aria-pressed") !== "true"; time = on ? t.dataset.time : "";
    dlg.querySelectorAll("[data-time]").forEach(b => b.setAttribute("aria-pressed", String(on && b === t)));
  });
  $("form").addEventListener("submit", submit);
}

export async function openDemo(course) {
  if (!dlg) build();
  const f = $("form"), old = remember.get();
  f.hidden = false; $(".dd-ok").hidden = true; $(".dd-err").hidden = true;
  if (course && [...f.course.options].some(o => o.value === course)) f.course.value = course;
  if (!f.name.value) f.name.value = old.name || "";
  if (!f.phone.value) f.phone.value = old.phone || "";
  if (!dlg.open) dlg.showModal();
  (f.name.value ? f.phone.value ? $(".dd-go") : f.phone : f.name).focus();
  window.gtag && gtag("event", "book_demo_open");
  fillCourseSelect(f.course).then(names => { if (names && course && names[course]) f.course.value = course; });
  const u = await onAuthReady().catch(() => null);
  if (u && !f.name.value) f.name.value = u.displayName || "";
}

async function submit(e) {
  e.preventDefault();
  const f = $("form"), btn = $(".dd-go"), name = f.name.value.trim(), phone = cleanPhone(f.phone.value);
  const fail = (m, el) => { $(".dd-err").textContent = m; $(".dd-err").hidden = false; el?.focus(); };
  $(".dd-err").hidden = true;
  if (name.length < 2) return fail("Enter your name.", f.name);
  if (!phone) return fail("Enter a 10-digit WhatsApp number. Outside India, start with + and your country code.", f.phone);
  btn.disabled = true; btn.textContent = "Booking…";
  try {
    const email = getCurrentUser()?.email || undefined, courseName = f.course.selectedOptions[0].text;
    const r = await api("/demos", { method: "POST", body: { name, phone, course: f.course.value, preferredTime: time || undefined, email } });
    remember.set({ name, phone: f.phone.value.trim() });
    window.fbq && fbq("track", "Lead"); window.gtag && gtag("event", "book_demo", { course: courseName });
    $("[data-msg]").textContent = `Thanks, ${name.split(/\s+/)[0]}. ${r.already ? "You had already asked for this demo, so we kept one request." : ""} We'll message you on WhatsApp to confirm a time for ${courseName}.`.replace(/\s+/g, " ");
    const link = $("[data-wa]"); link.hidden = !wa;
    link.href = `https://wa.me/${wa}?text=${encodeURIComponent(`Hi! I booked a free demo for ${courseName}. My name is ${name}.${time ? " Best time: " + time + "." : ""}`)}`;
    f.hidden = true; $(".dd-ok").hidden = false; $(".dd-ok h2").focus();
    document.dispatchEvent(new CustomEvent("demo-booked"));
  } catch (x) { fail(x.message); }
  finally { btn.disabled = false; btn.textContent = "Book my free demo"; }
}

document.addEventListener("click", e => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !/\/demo(\.html)?$/.test(u.pathname) || typeof HTMLDialogElement === "undefined") return;
  e.preventDefault(); openDemo(u.searchParams.get("course"));
});
