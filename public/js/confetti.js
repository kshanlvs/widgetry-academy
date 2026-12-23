/* ===== A short burst of confetti after a payment. Skipped for people who prefer less motion. ===== */
export function celebrate() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  if (!g) return;
  cv.setAttribute("aria-hidden", "true"); cv.dataset.confetti = "1";
  cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000";
  const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr; g.scale(dpr, dpr); document.body.append(cv);
  const colours = ["#f2a900", "#3fc79f", "#0f6b56", "#ffffff", "#ffd166"], n = Math.min(150, Math.round(W / 6) + 60);
  // Two bursts from the lower corners, like the four squares of the logo flying up
  const bits = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0, a = (left ? -1 : -2.14) + (Math.random() - .5) * .8, v = H * (.95 + Math.random() * .75);
    return { x: left ? 0 : W, y: H * .85, vx: Math.cos(a) * v * .7, vy: Math.sin(a) * v, s: 6 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * 12, c: colours[i % colours.length] };
  });
  let last = performance.now(); const start = last;
  requestAnimationFrame(function frame(now) {
    const dt = Math.min(.04, (now - last) / 1000), age = (now - start) / 1000; last = now;
    g.clearRect(0, 0, W, H); g.globalAlpha = Math.max(0, Math.min(1, 3.2 - age));
    for (const b of bits) {
      b.vy += H * 1.5 * dt; b.vx *= 1 - .9 * dt; b.vy *= 1 - .5 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 1.6)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s); g.restore();
    }
    if (age < 3.2) requestAnimationFrame(frame); else cv.remove();
  });
}
