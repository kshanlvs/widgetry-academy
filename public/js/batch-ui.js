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
export function renderRegister(root, detail, { onSave, canEdit = true }) {
  const sessions = detail.sessions;
  const members = detail.members;
  let selectedId = defaultSession(sessions)?.id;

  const draw = () => {
    const s = sessions.find(x => x.id === selectedId);
    const statusOf = (sess, memberId) => sess?.attendance?.find(a => a.memberId === memberId)?.status ?? null;
    root.innerHTML = `
      <div class="bt-sessions" role="tablist" aria-label="Sessions">${sessions.map(x => {
        const [label, tone] = STATE_LABEL[x.state] || ["", ""];
        return `<button type="button" role="tab" class="bt-chip ${tone} ${x.id === selectedId ? "on" : ""}" aria-selected="${x.id === selectedId}" data-session="${x.id}">
          <b>${x.no}</b><span>${esc(fmtDay(x.startsAt))}</span><small>${esc(label)}</small></button>`;
      }).join("")}</div>
      ${s ? `<div class="bt-register">
        <div class="bt-reg-head">
          <div><h3>Session ${s.no} · ${esc(fmtDateTime(s.startsAt))}</h3>
          <p class="bt-hint">${s.state === "upcoming" ? "Attendance opens at the start time." : s.state === "cancelled" ? "This session was cancelled." : canEdit ? "Mark each student, then save." : "Read only."}</p></div>
        </div>
        ${members.length === 0 ? `<p class="bt-hint">No students in this batch yet.</p>` : `
        <ul class="bt-members">${members.map(m => {
          const cur = statusOf(s, m.id);
          return `<li class="bt-member">
            <span class="bt-name">${esc(m.name)}</span>
            <div class="bt-seg" role="radiogroup" aria-label="Attendance for ${esc(m.name)}">
              ${["present", "late", "absent"].map(v => `<button type="button" role="radio" aria-checked="${cur === v}" class="${v} ${cur === v ? "on" : ""}" data-member="${m.id}" data-value="${v}" ${canEdit && s.state !== "cancelled" && s.state !== "upcoming" ? "" : "disabled"}>${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}
            </div>
          </li>`;
        }).join("")}</ul>
        <div class="bt-actions">
          ${canEdit && s.state !== "cancelled" && s.state !== "upcoming" ? `<button type="button" class="bt-btn" data-save="held">Save attendance</button>` : ""}
          ${canEdit && s.state !== "held" && s.state !== "upcoming" ? `<button type="button" class="bt-btn ghost" data-save="cancelled">${s.state === "cancelled" ? "Reopen session" : "Mark as cancelled"}</button>` : ""}
        </div>`}
      </div>` : ""}`;
  };

  // Local choices live here until the mentor saves
  root.addEventListener("click", async e => {
    const chip = e.target.closest("[data-session]");
    if (chip) { selectedId = Number(chip.dataset.session); draw(); return; }
    const seg = e.target.closest("[data-member]");
    if (seg && !seg.disabled) {
      const sid = selectedId;
      const s = sessions.find(x => x.id === sid);
      const member = s.attendance.find(a => a.memberId === Number(seg.dataset.member));
      if (member) member.status = seg.dataset.value;
      draw();
      return;
    }
    const save = e.target.closest("[data-save]");
    if (save) {
      const s = sessions.find(x => x.id === selectedId);
      const status = save.dataset.save;
      const records = status === "held"
        ? s.attendance.filter(a => a.status).map(a => ({ memberId: a.memberId, status: a.status }))
        : [];
      if (status === "held" && records.length < members.length) {
        const missing = members.length - records.length;
        if (!confirm(`${missing} student${missing === 1 ? " has" : "s have"} no attendance marked. Save anyway? They will show as not recorded.`)) return;
      }
      save.disabled = true;
      try {
        await onSave(s.id, { status, records });
      } catch (err) {
        alert(err.message || "Could not save. Please try again.");
      } finally { save.disabled = false; }
    }
  });

  draw();
  return { refresh(newDetail) { sessions.splice(0, sessions.length, ...newDetail.sessions); members.splice(0, members.length, ...newDetail.members); selectedId = selectedId ?? defaultSession(sessions)?.id; draw(); } };
}
