"use client";

import { useEffect, useRef } from "react";

/**
 * Hero scene: a dot-matrix radio dish listening to the physical world. Dashed range rings and a
 * rotating sweep; signals (TEMP, RAIN, WIND, AQI) blip as the sweep passes. Pixel mountains, drifting
 * clouds and stars. Static layers are drawn once per resize to an offscreen canvas.
 */
export function HeroScene({ temperature }: { temperature: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tempRef = useRef<number | null>(temperature);
  useEffect(() => {
    tempRef.current = temperature;
  }, [temperature]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const INK = "236,238,240";
    const SIG = "76,125,255";
    const SOFT = "143,184,255";

    let W = 0, H = 0, dpr = 1;
    let rcx = 0, rcy = 0, R = 0, desktop = true;
    let staticLayer: HTMLCanvasElement | null = null;
    let stars: { x: number; y: number; p: number }[] = [];
    let clouds: { x: number; y: number; rows: number[]; speed: number }[] = [];
    let raf = 0;

    const dot = (c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, a: number) => {
      c.fillStyle = `rgba(${color},${a})`;
      c.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
    };
    // Dotted line: one dot every `step` px.
    const dline = (c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, step: number, color: string, a: number, size = 1.6) => {
      const n = Math.max(1, Math.floor(Math.hypot(x2 - x1, y2 - y1) / step));
      for (let i = 0; i <= n; i++) dot(c, x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, size, color, a);
    };
    // Dashed circle made of dots.
    const dcircle = (c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) => {
      const n = Math.floor((2 * Math.PI * r) / 5);
      for (let i = 0; i < n; i++) {
        if (i % 6 > 3) continue;
        const t = (i / n) * Math.PI * 2;
        dot(c, x + Math.cos(t) * r, y + Math.sin(t) * r, 1.6, color, a);
      }
    };

    // Peaked ridgeline: a few triangular mountains plus a little noise.
    const ridge = (seed: number, base: number, amp: number) => {
      let r = seed * 9301 + 49297;
      const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
      const peaks = Array.from({ length: 6 }, () => ({ c: rand() * W, h: (0.4 + rand() * 0.6) * amp, slope: 0.35 + rand() * 0.5 }));
      const pts: number[] = [];
      for (let x = 0; x <= W; x += 4) {
        let h = 0;
        for (const p of peaks) h = Math.max(h, p.h - Math.abs(x - p.c) * p.slope);
        h += Math.sin(x * 0.05 + seed) * 3 + Math.sin(x * 0.13 + seed * 3) * 2;
        pts.push(base - Math.max(0, h));
      }
      return pts;
    };

    const buildStatic = () => {
      const layer = document.createElement("canvas");
      layer.width = W * dpr;
      layer.height = H * dpr;
      const c = layer.getContext("2d")!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);

      // range rings + crosshair
      for (const k of [0.2, 0.4, 0.6, 0.8, 1.0, 1.22]) dcircle(c, rcx, rcy, R * k, INK, k > 1 ? 0.22 : 0.38);
      dline(c, rcx - R * 1.45, rcy, rcx + R * 1.45, rcy, 9, INK, 0.45);
      dline(c, rcx, rcy - R * 1.35, rcx, rcy + R * 1.35, 9, INK, 0.45);
      for (let i = -6; i <= 6; i++) {
        if (i === 0) continue;
        dot(c, rcx + i * R * 0.2, rcy, 3, INK, 0.7);
        dot(c, rcx, rcy + i * R * 0.2, 3, INK, 0.7);
      }

      // dish: rim plane faces the radar centre
      const F = { x: rcx - R * 0.08, y: rcy + R * 0.1 }; // feed horn
      const D = { x: rcx - R * 0.66, y: rcy + R * 0.78 }; // dish centre
      const vx = F.x - D.x, vy = F.y - D.y, vl = Math.hypot(vx, vy);
      const v = { x: vx / vl, y: vy / vl }; // dish axis
      const u = { x: -v.y, y: v.x };
      const rx = R * 0.6, ry = R * 0.3, depth = R * 0.24;
      const rim = (t: number, k: number) => {
        const cxk = D.x - v.x * depth * (1 - k * k);
        const cyk = D.y - v.y * depth * (1 - k * k);
        return { x: cxk + u.x * rx * k * Math.cos(t) + v.x * ry * k * Math.sin(t), y: cyk + u.y * rx * k * Math.cos(t) + v.y * ry * k * Math.sin(t) };
      };
      // mesh rings
      for (const k of [0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 1]) {
        const n = Math.floor(120 * k) + 24;
        for (let i = 0; i < n; i++) {
          const p = rim((i / n) * Math.PI * 2, k);
          dot(c, p.x, p.y, k === 1 ? 2.2 : 1.5, INK, k === 1 ? 0.95 : 0.6);
        }
      }
      // mesh spokes
      for (let i = 0; i < 24; i++) {
        const t = (i / 24) * Math.PI * 2;
        let prev = rim(t, 0.2);
        for (let k = 0.25; k <= 1.001; k += 0.05) {
          const p = rim(t, k);
          dline(c, prev.x, prev.y, p.x, p.y, 4, INK, 0.45, 1.3);
          prev = p;
        }
      }
      // feed struts
      for (const t of [0.6, 2.2, 3.8, 5.3]) {
        const p = rim(t, 1);
        dline(c, p.x, p.y, F.x, F.y, 4, INK, 0.7);
      }
      for (let i = 0; i < 10; i++) dot(c, F.x + (Math.random() - 0.5) * 8, F.y + (Math.random() - 0.5) * 8, 2, INK, 0.9);

      // mount + building
      const baseY = H * 0.88;
      const back = { x: D.x - v.x * depth * 1.1, y: D.y - v.y * depth * 1.1 };
      const top = { x: back.x + R * 0.05, y: Math.min(baseY - R * 0.42, back.y + R * 0.25) };
      dline(c, back.x - R * 0.12, back.y, top.x - R * 0.06, top.y, 4, INK, 0.8, 2);
      dline(c, back.x + R * 0.12, back.y, top.x + R * 0.06, top.y, 4, INK, 0.8, 2);
      dline(c, top.x - R * 0.1, top.y, top.x + R * 0.1, top.y, 4, INK, 0.8, 2);
      for (const s of [-1, 1]) dline(c, top.x + s * R * 0.08, top.y, top.x + s * R * 0.14, baseY - R * 0.2, 4, INK, 0.75, 2);
      dline(c, top.x - R * 0.08, top.y + R * 0.1, top.x + R * 0.08, top.y + R * 0.1, 4, INK, 0.5);
      const bw = R * 0.62, bh = R * 0.2, bx = top.x - bw / 2, by = baseY - bh;
      dline(c, bx, by, bx + bw, by, 4, INK, 0.9, 2);
      dline(c, bx, baseY, bx + bw, baseY, 4, INK, 0.9, 2);
      dline(c, bx, by, bx, baseY, 4, INK, 0.9, 2);
      dline(c, bx + bw, by, bx + bw, baseY, 4, INK, 0.9, 2);
      for (let i = 0; i < 8; i++) {
        if (i === 2 || i === 5) continue;
        const wx = bx + bw * 0.12 + i * (bw * 0.1);
        c.fillStyle = `rgba(${SOFT},0.9)`;
        c.fillRect(wx, by + bh * 0.35, bw * 0.06, bh * 0.3);
      }

      // mountains: three ridges, dotted, front one with a blue rim
      const layers = [
        { base: H * 0.86, amp: R * 0.75, seed: 1.7, a: 0.3, gap: 9 },
        { base: H * 0.95, amp: R * 0.6, seed: 4.2, a: 0.45, gap: 7 },
        { base: H * 1.04, amp: R * 0.45, seed: 7.9, a: 0.65, gap: 6 },
      ];
      layers.forEach((L, li) => {
        const pts = ridge(L.seed, L.base, L.amp);
        pts.forEach((y, i) => {
          const x = i * 4;
          if (x > bx - 6 && x < bx + bw + 6 && y > by - 4 && li > 0) return;
          // ridge line: bright, the front ridge in signal blue
          dot(c, x, y, 2, li === 2 ? SOFT : INK, 0.55 + li * 0.15);
          // fill: denser and brighter right under the ridge, fading downward
          for (let yy = y + L.gap; yy < H; yy += L.gap) {
            const depthFade = Math.max(0, 1 - (yy - y) / (R * 0.9));
            if ((i + Math.floor(yy / L.gap)) % 2 === 0 && depthFade > 0.05) {
              dot(c, x, yy, 1.4, li === 2 ? SOFT : INK, (L.a + 0.15) * depthFade);
            }
          }
        });
      });
      staticLayer = layer;
    };

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      desktop = W > 900;
      R = desktop ? Math.min(H * 0.36, W * 0.22) : Math.min(W * 0.34, H * 0.2);
      rcx = desktop ? W * 0.73 : W * 0.66;
      rcy = desktop ? H * 0.42 : H * 0.64;
      stars = Array.from({ length: desktop ? 22 : 10 }, () => ({
        x: W * (desktop ? 0.42 : 0.05) + Math.random() * W * (desktop ? 0.56 : 0.9),
        y: Math.random() * H * 0.62,
        p: Math.random() * Math.PI * 2,
      }));
      const mkCloud = (x: number, y: number) => ({
        x,
        y,
        rows: Array.from({ length: 4 }, (_, i) => 30 + Math.random() * 60 - Math.abs(i - 1.5) * 18),
        speed: 4 + Math.random() * 4,
      });
      clouds = desktop ? [mkCloud(W * 0.42, H * 0.13), mkCloud(W * 0.37, H * 0.55), mkCloud(W * 0.9, H * 0.72)] : [mkCloud(W * 0.1, H * 0.48)];
      buildStatic();
    };
    resize();
    window.addEventListener("resize", resize);

    const targets = [
      { label: "TEMP", angle: -2.35, k: 0.82, live: true },
      { label: "RAIN", angle: -1.05, k: 1.0, live: false },
      { label: "WIND", angle: -0.18, k: 1.12, live: false },
      { label: "AQI", angle: 0.75, k: 0.95, live: false },
    ];

    const draw = (time: number) => {
      const t = time / 1000;
      ctx.clearRect(0, 0, W, H);

      // stars
      for (const s of stars) {
        const a = 0.35 + 0.45 * Math.sin(t * 1.3 + s.p) ** 2;
        dot(ctx, s.x, s.y, 2, INK, a);
        dot(ctx, s.x - 3, s.y, 1, INK, a * 0.6);
        dot(ctx, s.x + 3, s.y, 1, INK, a * 0.6);
        dot(ctx, s.x, s.y - 3, 1, INK, a * 0.6);
        dot(ctx, s.x, s.y + 3, 1, INK, a * 0.6);
      }

      // clouds drift
      for (const cl of clouds) {
        const x0 = ((cl.x + t * cl.speed) % (W + 200)) - 100;
        cl.rows.forEach((len, row) => {
          for (let i = 0; i < len; i += 3) dot(ctx, x0 + i + row * 6, cl.y + row * 4, 1.4, INK, 0.35 + row * 0.08);
        });
      }

      if (staticLayer) ctx.drawImage(staticLayer, 0, 0, W, H);

      // sweep: a dotted wedge with a fading trail
      const sweep = (t * 0.55) % (Math.PI * 2);
      const width = 0.55;
      for (let r = 10; r < R * 1.18; r += 5) {
        const step = 5 / r;
        for (let a = sweep - width; a <= sweep; a += step) {
          const k = 1 - (sweep - a) / width;
          dot(ctx, rcx + Math.cos(a) * r, rcy + Math.sin(a) * r, 1.6, SIG, 0.05 + k * k * 0.75);
        }
      }
      dot(ctx, rcx, rcy, 6, SOFT, 0.9);

      // targets blip when the sweep passes
      ctx.font = '600 13px "Geist Mono", ui-monospace, monospace';
      for (const tg of targets) {
        const ang = ((tg.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        let since = sweep - ang;
        if (since < 0) since += Math.PI * 2;
        const glow = since < 2 ? 1 - since / 2 : 0;
        const x = rcx + Math.cos(tg.angle) * R * tg.k;
        const y = rcy + Math.sin(tg.angle) * R * tg.k;
        const a = tg.live ? 0.55 + glow * 0.45 : 0.3 + glow * 0.35;
        const b = 9;
        ctx.strokeStyle = `rgba(${SIG},${a})`;
        ctx.lineWidth = 2;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(x + sx * b, y + sy * (b - 5));
          ctx.lineTo(x + sx * b, y + sy * b);
          ctx.lineTo(x + sx * (b - 5), y + sy * b);
          ctx.stroke();
        }
        dot(ctx, x, y, 6, SIG, a);
        ctx.fillStyle = `rgba(${tg.live ? SOFT : INK},${tg.live ? 0.95 : 0.45})`;
        ctx.fillText(`[${tg.label}]`, x - 18, y - 18);
        const temp = tempRef.current;
        const sub = tg.live ? (temp !== null ? `${temp.toFixed(1)} °C` : "") : "SOON";
        if (sub) {
          ctx.font = '11px "Geist Mono", ui-monospace, monospace';
          ctx.fillStyle = `rgba(${tg.live ? INK : INK},${tg.live ? 0.5 + glow * 0.5 : 0.3})`;
          ctx.fillText(sub, x - 18, y + 26);
          ctx.font = '600 13px "Geist Mono", ui-monospace, monospace';
        }
        if (tg.live && glow > 0.6) {
          ctx.strokeStyle = `rgba(${SOFT},${(glow - 0.6) * 1.5})`;
          ctx.beginPath();
          ctx.arc(x, y, 14 + (1 - glow) * 40, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}
