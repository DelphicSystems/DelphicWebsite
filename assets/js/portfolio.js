/* "A portfolio, not a strategy": illustrative live timeline.
   Time scrolls left. Each strategy joins at "now", branching off the portfolio, and runs
   forward until it retires. The portfolio is the equal-weight mean of the live strategies'
   returns: it builds up to N strategies, then keeps rotating (oldest retires, a new one joins).
   Synthetic data only. */
(() => {
  "use strict";
  const canvas = document.getElementById("portfolio-chart");
  const slider = document.getElementById("nstrat");
  const out = document.getElementById("nstrat-out");
  if (!canvas || !slider) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d");
  const K = Number(slider.max);
  const MU = 0.16;        // drift per step
  const STEP_MS = 85;     // one time step
  const WIN = 240;        // visible steps
  const ADD_STEPS = 20;   // build-up: one new strategy every n steps (12 by the time the line reaches "now")
  const SETTLE = 40;      // pause after build-up before rotating
  const FRESH = 45;       // steps a new strategy stays highlighted

  // seeded gaussian
  let seed = 20261128;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());

  // state: absolute step indices; P holds portfolio values from step `base`
  let head = 0, base = 0;
  let P = [0];
  let strats = []; // { start, end|null, mu, v: values from start }
  let target = K, touched = false, built = false, nextEvent = 0;

  const live = () => strats.filter((s) => s.end === null);
  const join = () => strats.push({ start: head, end: null, mu: MU * (0.6 + rand() * 0.8), v: [P[head - base]] });
  const retireOldest = () => { const s = live()[0]; if (s) s.end = head; };

  const advance = () => {
    head++;
    const ls = live();
    let sum = 0;
    for (const s of ls) { const r = s.mu + gauss(); s.v.push(s.v[s.v.length - 1] + r); sum += r; }
    P.push(P[P.length - 1] + (ls.length ? sum / ls.length : 0));

    const n = ls.length;
    if (n < target) {
      if (head >= nextEvent) { join(); nextEvent = head + (built ? 4 : ADD_STEPS); }
    } else if (n > target) {
      retireOldest();
    } else if (!built) {
      built = true; nextEvent = head + SETTLE;
    } else if (head >= nextEvent) {
      retireOldest(); join(); nextEvent = head + 14 + Math.floor(rand() * 16);
    }

    // forget what has scrolled out of view
    const keep = head - WIN - 4;
    if (keep - base > 60) { P.splice(0, keep - base); base = keep; }
    strats = strats.filter((s) => s.end === null || s.end >= keep);

    const nl = live().length;
    out.value = String(nl);
    if (!touched) slider.value = String(nl);
  };

  // drawing
  let W = 0, H = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const pad = { l: 24, r: 40, t: 28, b: 28 };
  // tau: the displayed "now", trailing the simulation by up to one step so the newest
  // segment can grow smoothly instead of popping in
  let origin = 0, tau = 0, lo = -6, hi = 6;
  const X = (i) => pad.l + ((i - origin) / WIN) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);

  const fitY = (snap) => {
    const i0 = Math.max(base, Math.ceil(origin));
    let mn = Infinity, mx = -Infinity;
    for (let i = i0; i <= head; i++) { const v = P[i - base]; mn = Math.min(mn, v); mx = Math.max(mx, v); }
    for (const s of strats) {
      const a = Math.max(s.start, i0), b = s.end ?? head;
      for (let i = a; i <= b; i++) { const v = s.v[i - s.start]; mn = Math.min(mn, v); mx = Math.max(mx, v); }
    }
    const mid = (mn + mx) / 2, span = Math.max(24, mx - mn) * 1.1;
    const gl = mid - span / 2, gh = mid + span / 2;
    if (snap) { lo = gl; hi = gh; } else { lo += (gl - lo) * 0.06; hi += (gh - hi) * 0.06; }
  };

  const at = (val, t) => { const f = Math.floor(t), k = t - f; return k ? val(f) + (val(f + 1) - val(f)) * k : val(f); };
  const path = (from, to, val) => {
    ctx.beginPath();
    ctx.moveTo(X(from), Y(val(from)));
    for (let i = from + 1; i <= to; i++) ctx.lineTo(X(i), Y(val(i)));
    if (to > Math.floor(to)) ctx.lineTo(X(to), Y(at(val, to)));
    ctx.stroke();
  };

  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    const i0 = Math.max(base, Math.floor(origin));
    ctx.lineJoin = "round"; ctx.lineCap = "round";

    // "now" marker
    const nx = X(tau);
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = "rgba(245,245,242,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(nx, pad.t - 10); ctx.lineTo(nx, H - pad.b + 10); ctx.stroke();
    ctx.restore();

    // strategies: live ones grey (new ones a touch brighter), retired ones dimmer
    for (const s of strats) {
      const a = Math.max(s.start, i0), b = s.end !== null && s.end <= tau ? s.end : tau;
      if (b <= a) continue;
      const on = s.end === null || s.end > tau;
      const fresh = on ? Math.max(0, 1 - (tau - s.start) / FRESH) : 0;
      const alpha = on ? 0.3 + 0.35 * fresh : 0.15;
      ctx.strokeStyle = `rgba(245,245,242,${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2 + 0.3 * fresh;
      path(a, b, (i) => s.v[i - s.start]);
    }

    // portfolio
    ctx.strokeStyle = "#FFB020";
    ctx.lineWidth = 2.6;
    ctx.shadowColor = "rgba(255,176,32,0.45)";
    ctx.shadowBlur = 12;
    const pv = (i) => P[i - base];
    if (tau > i0) path(i0, tau, pv);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#FFB020";
    ctx.beginPath(); ctx.arc(nx, Y(at(pv, tau)), 4.5, 0, Math.PI * 2); ctx.fill();

    // markers: filled dot where a strategy joins, open ring where it retires
    for (const s of strats) {
      if (s.start >= i0 && s.start <= tau) {
        ctx.fillStyle = "rgba(245,245,242,0.85)";
        ctx.beginPath(); ctx.arc(X(s.start), Y(s.v[0]), 3, 0, Math.PI * 2); ctx.fill();
      }
      if (s.end !== null && s.end >= i0 && s.end <= tau) {
        ctx.strokeStyle = "rgba(245,245,242,0.7)";
        ctx.lineWidth = 1.5;
        ctx.fillStyle = "#131315";
        ctx.beginPath(); ctx.arc(X(s.end), Y(s.v[s.end - s.start]), 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }

    // fade the past out at the left edge
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    const g = ctx.createLinearGradient(0, 0, pad.l + 80, 0);
    g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, pad.l + 80, H);
    ctx.restore();
  };

  const render = () => { tau = head; origin = Math.max(0, tau - WIN); fitY(true); draw(); };

  // loop
  let acc = 0, last = 0, raf = 0, running = false;
  const frame = (now) => {
    acc += Math.min(200, now - (last || now)); last = now;
    while (acc >= STEP_MS) { advance(); acc -= STEP_MS; }
    tau = Math.max(0, head - 1 + acc / STEP_MS);
    origin = Math.max(0, tau - WIN);
    fitY(false);
    draw();
    raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!running && !reduceMotion) { running = true; last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };

  slider.addEventListener("input", () => {
    touched = true; target = Number(slider.value);
    if (reduceMotion) { for (let i = 0; i < 80; i++) advance(); render(); }
  });

  join(); nextEvent = ADD_STEPS; // start alone, then add one at a time
  if (reduceMotion) for (let i = 0; i < 700; i++) advance(); // static snapshot of the steady state

  let inView = false;
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    inView && !document.hidden ? start() : stop();
  }, { threshold: 0.4 }).observe(canvas);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : inView && start()));

  let rt;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { size(); render(); }, 120); });
  size(); render();
})();
