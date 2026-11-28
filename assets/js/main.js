(() => {
  "use strict";

  const AMBER = [255, 176, 32];
  const WHITE = [245, 245, 242];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;

  /* ---------------------------------------------------------------
     Hero field: a grid of noisy dots hiding a signal.
     The lens (cursor, or a slow auto-drift when idle) reveals it.
  ---------------------------------------------------------------- */
  const canvas = document.getElementById("field");
  const hero = canvas && canvas.parentElement;
  if (canvas && hero) {
    const ctx = canvas.getContext("2d");
    let W = 0, H = 0, DPR = 1, S = 26, R = 240;
    let dots = [];

    // seeded random so the field looks the same on every load
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

    const waves = [
      { f: 1.3, a: 0.16, p: rand() * 6.28, s: 0.05 },
      { f: 2.9, a: 0.07, p: rand() * 6.28, s: -0.08 },
      { f: 6.1, a: 0.035, p: rand() * 6.28, s: 0.12 },
      { f: 11.7, a: 0.015, p: rand() * 6.28, s: -0.2 },
    ];
    const signal = (x, t) => {
      const u = x / Math.max(W, 1);
      let y = 0.55 - 0.12 * u; // gentle upward drift: the edge
      for (const w of waves) y += w.a * Math.sin(u * w.f * Math.PI + w.p + t * w.s);
      return y * H;
    };

    const build = () => {
      const rect = hero.getBoundingClientRect();
      W = rect.width; H = rect.height;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      S = W < 640 ? 20 : 26;
      R = Math.max(150, Math.min(320, W * 0.26));
      seed = 42;
      dots = [];
      for (let gy = S / 2; gy < H; gy += S) {
        for (let gx = S / 2; gx < W; gx += S) {
          dots.push({
            x: gx + (rand() - 0.5) * S * 0.7,
            y: gy + (rand() - 0.5) * S * 0.7,
            p: rand() * 6.28,
            f: 0.6 + rand() * 1.4,
            b: 0.08 + rand() * 0.12,
          });
        }
      }
    };

    // lens state
    const lens = { x: 0, y: 0, tx: 0, ty: 0, k: 0 };
    let lastPointer = -1e9;
    const ripples = [];

    const local = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    hero.addEventListener("pointermove", (e) => {
      const p = local(e);
      lens.tx = p.x; lens.ty = p.y; lastPointer = performance.now();
    });
    hero.addEventListener("pointerdown", (e) => {
      if (e.target.closest("a")) return;
      const p = local(e);
      lens.tx = p.x; lens.ty = p.y; lastPointer = performance.now();
      ripples.push({ x: p.x, y: p.y, t0: performance.now() });
      if (ripples.length > 6) ripples.shift();
    });

    const hint = document.getElementById("hint");
    if (hint && coarse) hint.textContent = "Tap anywhere. Find the signal in the noise.";

    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const smooth = (k) => k * k * (3 - 2 * k);

    const frame = (now) => {
      const t = now / 1000;

      // idle: let the lens drift along the signal by itself
      const idle = now - lastPointer > 2600;
      if (idle) {
        const ax = W * (0.62 + 0.26 * Math.sin(t * 0.13));
        lens.tx = ax; lens.ty = signal(ax, t);
      }
      const ease = idle ? 0.03 : 0.16;
      lens.x += (lens.tx - lens.x) * ease;
      lens.y += (lens.ty - lens.y) * ease;
      lens.k += ((idle ? 0.75 : 1) - lens.k) * 0.05;

      ctx.clearRect(0, 0, W, H);

      // the signal itself, only visible inside the lens
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      let px = Math.max(0, lens.x - R), py = signal(px, t);
      for (let x = px + 6; x <= Math.min(W, lens.x + R); x += 6) {
        const y = signal(x, t);
        const d = Math.hypot((x + px) / 2 - lens.x, (y + py) / 2 - lens.y);
        const k = d < R ? smooth(1 - d / R) * lens.k : 0;
        if (k > 0.01) {
          ctx.strokeStyle = `rgba(${AMBER[0]},${AMBER[1]},${AMBER[2]},${(k * 0.9).toFixed(3)})`;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
        }
        px = x; py = y;
      }

      // ripple rings (brand: broken orbits)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        const age = (now - rp.t0) / 1000;
        if (age > 1.8) { ripples.splice(i, 1); continue; }
        rp.r = age * 420;
        rp.a = 1 - age / 1.8;
        ctx.save();
        ctx.strokeStyle = `rgba(245,245,242,${(rp.a * 0.25).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([rp.r * 1.6, rp.r * 0.35]);
        ctx.beginPath(); ctx.arc(rp.x, rp.y, rp.r, -1.1 + age, Math.PI * 2 - 1.1 + age); ctx.stroke();
        ctx.restore();
      }

      // the dots
      const near = S * 1.1;
      for (const d of dots) {
        const wob = reduceMotion ? 0 : Math.sin(t * d.f + d.p);
        const x = d.x + wob * 1.2;
        const y = d.y + Math.cos(t * d.f * 0.8 + d.p) * (reduceMotion ? 0 : 1.2);

        let alpha = d.b + wob * 0.04;
        let rad = 1.1;
        let col = WHITE;

        const dist = Math.hypot(x - lens.x, y - lens.y);
        if (dist < R) {
          const k = smooth(1 - dist / R) * lens.k;
          const dy = Math.abs(y - signal(x, t));
          const on = dy < near ? smooth(1 - dy / near) : 0;
          if (on > 0) {
            col = mix(WHITE, AMBER, Math.min(1, on * 1.4));
            alpha = alpha + (0.95 - alpha) * k * on;
            rad = 1.1 + 2.8 * k * on;
          } else {
            alpha *= 1 - 0.7 * k; // the lens quiets the noise
          }
        }

        for (const rp of ripples) {
          const dd = Math.abs(Math.hypot(x - rp.x, y - rp.y) - rp.r);
          if (dd < 34) {
            const b = (1 - dd / 34) * rp.a;
            alpha = Math.min(1, alpha + b * 0.6);
            rad += b * 1.2;
          }
        }

        if (alpha < 0.02) continue;
        ctx.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${alpha.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
      }
    };

    let running = false, raf = 0;
    const loop = (now) => { frame(now); raf = requestAnimationFrame(loop); };
    const start = () => { if (!running && !reduceMotion) { running = true; raf = requestAnimationFrame(loop); } };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    build();
    lens.x = lens.tx = W * 0.7; lens.y = lens.ty = signal(lens.x, 0);
    if (reduceMotion) { lens.k = 0.8; frame(performance.now()); }

    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(hero);
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));

    let rt;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { build(); if (reduceMotion) frame(performance.now()); }, 120);
    });
  }

  /* ---------------------------------------------------------------
     Small things
  ---------------------------------------------------------------- */
  const nav = document.querySelector(".nav");
  const onScroll = () => nav && nav.classList.toggle("scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
})();
