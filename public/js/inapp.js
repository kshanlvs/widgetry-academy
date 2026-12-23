/* ===== Browsers inside other apps =====
   Google refuses sign-in inside the browsers of Instagram, Facebook and similar apps ("disallowed_useragent").
   People coming from our ads land there, so we say so up front and offer a way that works. */
const ua = navigator.userAgent || "";
export const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|Line\/|LinkedInApp|Snapchat|Twitter|MicroMessenger/i.test(ua);
const android = /Android/i.test(ua);

/** Shows a note next to a "Continue with Google" button when Google sign-in can't work here. */
export function warnInApp(button) {
  if (!IN_APP || !button || button.dataset.inapp) return;
  button.dataset.inapp = "1"; button.hidden = true;
  const p = document.createElement("p");
  p.className = "inapp-note";
  p.style.cssText = "margin:0;padding:12px 14px;border-radius:10px;background:#fff4d6;color:#4a3500;font-size:15px;line-height:1.45;text-align:left";
  p.append("Google sign-in doesn't work inside this app's browser. Use your email and password below, or open this page in ");
  if (android) {
    const a = document.createElement("a"); a.textContent = "Chrome"; a.style.cssText = "color:inherit;font-weight:700";
    a.href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;end`;
    p.append(a, ".");
  } else p.append("your phone's browser from the menu at the top.");
  button.after(p);
}
