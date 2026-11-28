"use client";

import { useEffect, useRef } from "react";

/**
 * Hero animation: the isobar mark, alive. Stepped 1-cell isobar rings (same math as brand/build.py)
 * are born at the consensus square and drift outward; stations sit on the rings and, every few
 * seconds, a market settles on their median. Rendered on a pixel grid.
 */
export function IsobarField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const INK = [236, 238, 240];
    const SIG = [76, 125, 255];
    const ALERT = [255, 182, 92];
    let W = 0, H = 0, C = 8, cols = 0, rows = 0;
    let sArr = new Float32Array(0), thArr = new Float32Array(0);
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      C = W < 700 ? 6 : 8;
      cols = Math.ceil(W / C);
      rows = Math.ceil(H / C);
      sArr = new Float32Array(cols * rows);
      thArr = new Float32Array(cols * rows);
    };
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    resize();
    window.addEventListener("resize", resize);
    cv.parentElement?.addEventListener("pointermove", onMove);

    const rScale = (th: number, t: number) =>
      1 + 0.1 * Math.sin(2 * th + 0.6 + t * 0.21) + 0.07 * Math.sin(3 * th + 2.1 - t * 0.17) + 0.035 * Math.sin(5 * th + 0.3 + t * 0.33);
    const mix = (a: number[], b: number[], k: number) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k));
    const SPACING = 4.2;
    const SPEED = 0.55;
    const names = ["Lewisham", "Peckham", "E. Dulwich", "Catford", "Hither Grn", "Blackheath", "Greenwich"];
    const stations = names.map((area, i) => ({ th: (i / names.length) * Math.PI * 2 + 0.4, ring: 2 + (i % 3), id: `ST-000${i + 1}`, area }));
    let lastSettle = -10;
    let flash = 0;
    let raf = 0;

    const draw = (time: number) => {
      const t = time / 1000;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      const desktop = W > 900;
      const phone = W < 700;
      const cx = (desktop ? W * 0.74 : phone ? W * 0.9 : W * 0.88) / C + pointer.x * 1.5;
      const cy = (desktop ? H * 0.47 : phone ? H * 0.82 : H * 0.42) / C + pointer.y * 1.5;
      const Rmax = Math.min(desktop ? Math.min(H * 0.58, W * 0.28) : phone ? W * 0.6 : W * 0.34, 520) / C;
      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = "rgba(46,52,58,0.35)";
      for (let i = 0; i < cols; i += 2) for (let j = 0; j < rows; j += 2) ctx.fillRect(i * C + C / 2 - 0.5, j * C + C / 2 - 0.5, 1, 1);

      const i0 = Math.max(0, Math.floor(cx - Rmax * 1.35)), i1 = Math.min(cols - 1, Math.ceil(cx + Rmax * 1.35));
      const j0 = Math.max(0, Math.floor(cy - Rmax * 1.35)), j1 = Math.min(rows - 1, Math.ceil(cy + Rmax * 1.35));
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const x = i + 0.5 - cx, y = j + 0.5 - cy, th = Math.atan2(y, x);
          sArr[j * cols + i] = Math.hypot(x, y) / rScale(th, t);
          thArr[j * cols + i] = th;
        }
      const S = (i: number, j: number) => (i < i0 || i > i1 || j < j0 || j > j1 ? 1e9 : sArr[j * cols + i]);
      const phase = (t * SPEED) % SPACING;
      for (let L = phase + 1.6; L < Rmax; L += SPACING) {
        const life = L / Rmax;
        const fade = life < 0.12 ? life / 0.12 : life > 0.8 ? Math.max(0, (1 - life) / 0.2) : 1;
        const strength = 0.35 + 0.65 * life;
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++) {
            const v = sArr[j * cols + i];
            if (v >= L || v < L - 1.6) continue;
            if (S(i + 1, j) < L && S(i - 1, j) < L && S(i, j + 1) < L && S(i, j - 1) < L) continue;
            const k = Math.min(1, Math.pow(Math.max(0, Math.cos(thArr[j * cols + i] + 0.61)), 1.4) * strength);
            const c = mix(INK, SIG, k);
            ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.92 * fade})`;
            ctx.fillRect(i * C, j * C, C, C);
          }
      }

      if (t - lastSettle > 4.5) {
        lastSettle = t;
        flash = 1;
      }
      flash = Math.max(0, flash - 0.012);
      const core = mix(SIG, ALERT, flash);
      ctx.fillStyle = `rgb(${core[0]},${core[1]},${core[2]})`;
      ctx.fillRect(Math.floor(cx - 1) * C, Math.floor(cy - 1) * C, C * 2, C * 2);
      if (flash > 0) {
        const rr = (1 - flash) * Rmax * C * 0.9;
        ctx.strokeStyle = `rgba(255,182,92,${flash * 0.7})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.floor(cx) * C - rr, Math.floor(cy) * C - rr, rr * 2, rr * 2);
      }

      ctx.font = '10px "Geist Mono", ui-monospace, monospace';
      stations.forEach((st, n) => {
        const r = st.ring * SPACING * 0.92 * rScale(st.th, t);
        const px = Math.round(cx + Math.cos(st.th) * r) * C, py = Math.round(cy + Math.sin(st.th) * r) * C;
        if (px < 0 || px > W || py < 0 || py > H) return;
        ctx.strokeStyle = "rgba(236,238,240,0.85)";
        ctx.strokeRect(px - C * 0.5 + 0.5, py - C * 0.5 + 0.5, C * 2 - 1, C * 2 - 1);
        if (flash > 0.4 && n < 5) {
          ctx.strokeStyle = `rgba(76,125,255,${(flash - 0.4) * 1.4})`;
          ctx.beginPath();
          ctx.moveTo(px + C / 2, py + C / 2);
          ctx.lineTo(Math.floor(cx) * C, Math.floor(cy) * C);
          ctx.stroke();
        }
        if (n < 4 && desktop) {
          const temp = (8.6 + Math.sin(t * 0.7 + n) * 0.3 - (n === 3 ? 4 : 0)).toFixed(1);
          ctx.fillStyle = n === 3 ? "rgba(255,182,92,0.95)" : "rgba(154,163,171,0.95)";
          ctx.fillText(`${st.id} ${st.area} · ${temp} °C`, px + C * 2 + 6, py + C);
        }
      });
      if (flash > 0.2 && W > 600) {
        ctx.fillStyle = `rgba(255,182,92,${flash})`;
        ctx.fillText("MKT SETTLED · MEDIAN OF 5", Math.floor(cx + 2) * C + 10, Math.floor(cy - 2) * C);
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      cv.parentElement?.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`absolute inset-0 h-full w-full ${className}`} />;
}
