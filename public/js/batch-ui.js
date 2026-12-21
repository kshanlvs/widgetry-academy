// Shared pieces for batch tracking: progress, the session list and the attendance register.
// Used by the student dashboard, the mentor page and the admin page. Times are shown in India time.

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const IST = { timeZone: "Asia/Kolkata" };
export const fmtDay = iso => iso ? new Date(iso).toLocaleDateString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short" }) : "";
export const fmtDateTime = iso => iso ? new Date(iso).toLocaleString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) + " IST" : "";

export const STATE_LABEL = {
  held: ["Held", "ok"],
  upcoming: ["Upcoming", "soon"],
  not_recorded: ["Not recorded", "warn"],
  cancelled: ["Cancelled", "off"],
};

export function daysText(n) {
  if (n === null || n === undefined) return "";
  if (n <= 0) return "Last session is today or has passed";
  return n === 1 ? "1 day left" : `${n} days left`;
}

/** A progress bar with the key numbers: done out of total, days left and the next session. */
export function progressHtml(p, total) {
  const done = p.held;
  const pct = total ? Math.round((100 * done) / total) : 0;
  const next = p.nextSession
    ? `Next session ${fmtDateTime(p.nextSession.startsAt)}${p.nextSession.daysAway === 0 ? " (today)" : ""}`
    : p.finished ? "All sessions are over" : "";
  return `<div class="bt-progress">
    <div class="bt-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Sessions completed"><span style="width:${pct}%"></span></div>
    <div class="bt-stats">
      <span><b>${done}</b> of ${total} sessions done</span>
      ${p.daysLeft !== null && !p.finished ? `<span>${esc(daysText(p.daysLeft))}</span>` : ""}
      ${p.notRecorded ? `<span class="bt-warn">${p.notRecorded} to record</span>` : ""}
    </div>
    ${next ? `<p class="bt-next">${esc(next)}</p>` : ""}
  </div>`;
}

/** Compact row of session dots for the student's view. */
export function sessionDotsHtml(sessions) {
  return `<ol class="bt-dots" aria-label="Sessions">${sessions.map(s => {
    const [label, tone] = STATE_LABEL[s.state] || ["", ""];
    const mark = s.myAttendance === "absent" ? "✕" : s.state === "held" ? "✓" : s.state === "cancelled" ? "–" : "";
    const att = s.myAttendance ? ` · ${s.myAttendance === "late" ? "late" : s.myAttendance === "absent" ? "absent" : "present"}` : "";
    return `<li class="bt-dot ${tone}" title="Session ${s.no}: ${esc(label)}${att}"><span>${s.no}</span><i aria-hidden="true">${mark}</i><small>${esc(fmtDay(s.startsAt))}</small></li>`;
  }).join("")}</ol>`;
}

/** Default session to open: the first one still to record, else the next upcoming, else the last. */
function defaultSession(sessions) {
  return sessions.find(s => s.state === "not_recorded")
    || sessions.find(s => s.state === "upcoming")
    || sessions[sessions.length - 1];
}

/**
 * Attendance register. `detail` is the batch detail from the API. `onSave(sessionId, body)` must return a promise.
 * Students never see this. Mentors and admins do.
 */
export function renderRegister(root, detail, { onSave, onCode, canEdit = true }) {
  const sessions = detail.sessions;
  const members = detail.members;
  let selectedId = defaultSession(sessions)?.id;
  let query = "";
  let busy = false;

  // Last saved statuses per session, so unsaved changes can be counted.
  const saved = new Map();
  const remember = s => saved.set(s.id, new Map(s.attendance.map(a => [a.memberId, a.status ?? null])));
  sessions.forEach(remember);

  const current = () => sessions.find(x => x.id === selectedId);
  const editable = s => !!s && canEdit && s.state !== "cancelled" && s.state !== "upcoming";
  const statusOf = (s, memberId) => s.attendance.find(a => a.memberId === memberId)?.status ?? null;
  const setStatus = (s, memberId, status) => {
    const row = s.attendance.find(a => a.memberId === memberId);
    if (row) row.status = status; else s.attendance.push({ memberId, status, markedAt: null });
  };
  const changesIn = s => {
    if (!s) return 0;
    const base = saved.get(s.id) ?? new Map();
    return members.filter(m => statusOf(s, m.id) !== (base.get(m.id) ?? null)).length;
  };
  const tally = s => {
    const t = { present: 0, late: 0, absent: 0, none: 0 };
    for (const m of members) { const st = statusOf(s, m.id); if (st) t[st]++; else t.none++; }
    return t;
  };
  // Attendance across sessions that have been recorded as held
  const rateOf = memberId => {
    const recorded = sessions.filter(x => x.state === "held");
    if (!recorded.length) return null;
    const attended = recorded.filter(x => ["present", "late"].includes(statusOf(x, memberId))).length;
    return { attended, total: recorded.length, pct: Math.round((100 * attended) / recorded.length) };
  };
  const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();

  const rowHtml = (s, m) => {
    const cur = statusOf(s, m.id);
    const changed = (saved.get(s.id)?.get(m.id) ?? null) !== cur;
    const r = rateOf(m.id);
    const can = editable(s);
    return `<li class="bt-reg-row is-${cur ?? "none"}${changed ? " is-changed" : ""}">
      <div class="bt-who">
        <span class="bt-avatar" aria-hidden="true">${esc(initials(m.name))}</span>
        <div class="bt-who-text"><b>${esc(m.name)}</b><small>${esc(m.phone || m.email || "")}</small></div>
      </div>
      <div class="bt-rate" title="Attended across recorded sessions">${r ? `<b>${r.pct}%</b><small>${r.attended} of ${r.total}</small>` : `<small>No record yet</small>`}</div>
      <div class="bt-seg" role="radiogroup" aria-label="Attendance for ${esc(m.name)}">
        ${["present", "late", "absent"].map(v => `<button type="button" role="radio" aria-checked="${cur === v}" class="${v}${cur === v ? " on" : ""}" data-member="${m.id}" data-value="${v}" ${can ? "" : "disabled"}>${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}
      </div>
    </li>`;
  };

  const drawList = () => {
    const box = root.querySelector(".bt-list");
    if (!box) return;
    const s = current();
    const q = query.trim().toLowerCase();
    const shown = members.filter(m => !q || [m.name, m.email, m.phone].some(v => String(v || "").toLowerCase().includes(q)));
    box.innerHTML = shown.length
      ? `<ul class="bt-reg-rows">${shown.map(m => rowHtml(s, m)).join("")}</ul>`
      : `<p class="bt-hint">${members.length ? "No student matches that search." : "No students in this batch yet."}</p>`;
  };

  const draw = () => {
    const s = current();
    const can = editable(s);
    const dirty = changesIn(s);
    const t = s ? tally(s) : null;
    const canCancel = canEdit && s && s.state !== "held" && s.state !== "upcoming";
    root.innerHTML = `
      <div class="bt-sessions" role="tablist" aria-label="Sessions">${sessions.map(x => {
        const [label, tone] = STATE_LABEL[x.state] || ["", ""];
        const marked = members.length - tally(x).none;
        return `<button type="button" role="tab" class="bt-chip ${tone} ${x.id === selectedId ? "on" : ""}" aria-selected="${x.id === selectedId}" data-session="${x.id}">
          <b>${x.no}</b><span>${esc(fmtDay(x.startsAt))}</span><small>${esc(label)} · ${marked}/${members.length}</small>${changesIn(x) ? '<i class="bt-dot" title="Unsaved changes"></i>' : ""}</button>`;
      }).join("")}</div>
      ${s ? `<div class="bt-register">
        <div class="bt-reg-head">
          <div><h3>Session ${s.no} · ${esc(fmtDateTime(s.startsAt))}</h3>
          <p class="bt-hint">${s.state === "upcoming" ? "Attendance opens at the start time." : s.state === "cancelled" ? "This session was cancelled." : canEdit ? "Click a status to mark it. Click it again to clear it." : "Read only."}</p></div>
        </div>
        ${members.length === 0 ? `<p class="bt-hint">No students in this batch yet.</p>` : `
        <div class="bt-summary" aria-live="polite">
          <div class="bt-sum present"><b>${t.present}</b><span>Present</span></div>
          <div class="bt-sum late"><b>${t.late}</b><span>Late</span></div>
          <div class="bt-sum absent"><b>${t.absent}</b><span>Absent</span></div>
          <div class="bt-sum none"><b>${t.none}</b><span>Not marked</span></div>
        </div>
        <div class="bt-toolbar">
          <input type="search" class="bt-search" placeholder="Find a student" aria-label="Find a student" value="${esc(query)}">
          ${can ? `<div class="bt-quick">
            <button type="button" class="bt-btn ghost" data-all="present" ${t.none ? "" : "disabled"}>Mark unmarked present</button>
            <button type="button" class="bt-btn ghost" data-all="clear" ${t.present + t.late + t.absent ? "" : "disabled"}>Clear all</button>
          </div>` : ""}
        </div>
        ${onCode && can ? `<div class="bt-code">
          <div class="bt-code-text">${s.checkinCode
            ? `<span>Check-in code</span><b>${esc(s.checkinCode.slice(0, 3))} ${esc(s.checkinCode.slice(3))}</b><small>Students enter this in the app. A new code stops the old one working.</small>`
            : `<span>Check-in code</span><small>Get a code and show it in class so students can check in from the app.</small>`}</div>
          <button type="button" class="bt-btn ${s.checkinCode ? "ghost" : ""}" data-code>${s.checkinCode ? "New code" : "Get check-in code"}</button>
        </div>` : ""}
        <div class="bt-list"></div>
        ${can && dirty ? `<div class="bt-savebar">
          <span><b>${dirty}</b> unsaved change${dirty === 1 ? "" : "s"}</span>
          <div class="bt-savebtns">
            <button type="button" class="bt-btn ghost" data-discard>Discard</button>
            <button type="button" class="bt-btn" data-save="held">Save attendance</button>
          </div>
        </div>` : ""}
        ${can && !dirty ? `<p class="bt-hint">Everything is saved.</p>` : ""}
        <div class="bt-actions">
          ${canCancel ? `<button type="button" class="bt-btn ghost" data-save="cancelled">${s.state === "cancelled" ? "Reopen session" : "Mark as cancelled"}</button>` : ""}
        </div>`}
      </div>` : ""}`;
    drawList();
  };

  root.addEventListener("input", e => {
    if (e.target.matches(".bt-search")) { query = e.target.value; drawList(); }
  });

  root.addEventListener("click", async e => {
    if (busy) return;
    const chip = e.target.closest("[data-session]");
    if (chip) { selectedId = Number(chip.dataset.session); draw(); return; }
    const s = current();
    if (!s) return;

    const seg = e.target.closest("[data-member]");
    if (seg && !seg.disabled && editable(s)) {
      const memberId = Number(seg.dataset.member);
      const value = seg.dataset.value;
      setStatus(s, memberId, statusOf(s, memberId) === value ? null : value);
      draw();
      return;
    }

    const codeBtn = e.target.closest("[data-code]");
    if (codeBtn && onCode) {
      busy = true;
      codeBtn.disabled = true;
      try {
        const r = await onCode(s.id);
        s.checkinCode = r.code;
      } catch (err) {
        alert(err.message || "Could not get a check-in code. Please try again.");
      } finally {
        busy = false;
      }
      draw();
      return;
    }

    const all = e.target.closest("[data-all]");
    if (all && editable(s)) {
      const clear = all.dataset.all === "clear";
      if (clear && !confirm("Clear all attendance marks for this session? Nothing is saved until you click Save attendance.")) return;
      for (const m of members) {
        if (clear) setStatus(s, m.id, null);
        else if (!statusOf(s, m.id)) setStatus(s, m.id, "present");
      }
      draw();
      return;
    }

    if (e.target.closest("[data-discard]")) {
      const base = saved.get(s.id) ?? new Map();
      for (const m of members) setStatus(s, m.id, base.get(m.id) ?? null);
      draw();
      return;
    }

    const save = e.target.closest("[data-save]");
    if (save) {
      const mode = save.dataset.save;
      const t = tally(s);
      if (mode === "held" && t.none && !confirm(`${t.none} student${t.none === 1 ? " has" : "s have"} no attendance marked. Save anyway? They will show as not recorded.`)) return;
      const records = mode === "held"
        ? members.filter(m => statusOf(s, m.id)).map(m => ({ memberId: m.id, status: statusOf(s, m.id) }))
        : [];
      busy = true;
      save.disabled = true;
      try {
        await onSave(s.id, { status: mode, records });
        remember(s);
      } catch (err) {
        alert(err.message || "Could not save. Please try again.");
      } finally {
        busy = false;
      }
      draw();
    }
  });

  draw();
  return {
    refresh(newDetail) {
      sessions.splice(0, sessions.length, ...newDetail.sessions);
      members.splice(0, members.length, ...newDetail.members);
      sessions.forEach(remember);
      selectedId = selectedId ?? defaultSession(sessions)?.id;
      draw();
    },
  };
}
