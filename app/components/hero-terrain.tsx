"use client";

import { useEffect, useRef } from "react";

/**
 * Landing hero: a generated ASCII / dot-matrix mountain range under a dotted planet. The summit is the
 * "target" a market settles on: concentric rings pulse out from it, contour waves sweep across the
 * terrain, and the seven stations blink in the valley. The terrain is a projected heightfield sampled on
 * a screen-aligned grid, so every glyph sits on a pixel column like a character display.
 */

const BG = "#050607";
const INK = "#eceef0";
const SIGNAL = "#4c7dff";
const SOFT = "#8fb8ff";
const RAMP = " .,:;-=+*#";

// ---- noise -------------------------------------------------------------------------------------
function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Ridged fractal noise in [0, 1]: sharp crests, soft valleys. */
function ridged(x: number, y: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    const n = 1 - Math.abs(noise(x, y) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

type Pt = { x: number; y: number; b: number; d: number; white: boolean };

export function HeroTerrain({ temperature }: { temperature: number | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tempRef = useRef<number | null>(temperature);
  useEffect(() => {
    tempRef.current = temperature;
  }, [temperature]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const root = getComputedStyle(document.documentElement);
    const mono = root.getPropertyValue("--font-geist-mono").trim() || "monospace";
    const pixel = root.getPropertyValue("--font-pixel-circle").trim() || mono;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let cell = 7;
    let pts: Pt[] = [];
    let planetLayer: HTMLCanvasElement | null = null;
    let terrainLayer: HTMLCanvasElement | null = null; // terrain glyphs at rest
    let skyline: Path2D | null = null;
    let atlas: HTMLCanvasElement | null = null;
    let summit = { x: 0, y: 0 };
    let stars: { x: number; y: number; p: number; s: number; plus: boolean }[] = [];
    let stations: { x: number; y: number; p: number }[] = [];
    let mobile = false;

    /** Pre-rendered glyphs: row 0 = blue, row 1 = white; one column per ramp character. */
    function buildAtlas() {
      const a = document.createElement("canvas");
      const g = cell * dpr;
      a.width = g * RAMP.length;
      a.height = g * 2;
      const c = a.getContext("2d")!;
      c.font = `${Math.round(g * 1.15)}px ${mono}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      [SIGNAL, INK].forEach((color, row) => {
        c.fillStyle = color;
        for (let i = 1; i < RAMP.length; i++) c.fillText(RAMP[i], i * g + g / 2, row * g + g / 2 + g * 0.06);
      });
      return a;
    }

    function glyph(c: CanvasRenderingContext2D, x: number, y: number, b: number, white: boolean, alpha: number) {
      const i = Math.max(1, Math.min(RAMP.length - 1, Math.round(b * (RAMP.length - 1))));
      const g = cell * dpr;
      c.globalAlpha = alpha;
      c.drawImage(atlas!, i * g, white ? g : 0, g, g, Math.round(x - cell / 2), Math.round(y - cell / 2), cell, cell);
    }

    function build() {
      const rect = canvas!.getBoundingClientRect();
      W = Math.max(1, Math.floor(rect.width));
      H = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = W * dpr;
      canvas!.height = H * dpr;
      mobile = W < 768;
      cell = mobile ? 7 : W > 1600 ? 8 : 7;
      atlas = buildAtlas();

      // Camera and target placement (screen space first, then solve for the world).
      const horizon = mobile ? H - 50 : H * 0.6;
      const F = W * (mobile ? 0.95 : 0.55);
      const camH = 1;
      const target = mobile ? { x: W * 0.4, y: H - 215 } : { x: W * 0.68, y: H * 0.33 };
      const zs = 6.5;
      const xs = ((target.x - W / 2) * zs) / F;
      const peak = camH + ((horizon - target.y) * zs) / F;
      const sigma = 1.5;
      // The summit plus a few lesser peaks, so it reads as a range rather than a lone cone.
      const peaks = [
        { x: xs, z: zs, h: peak, s: sigma },
        { x: xs - 2.4, z: zs + 1.6, h: peak * 0.44, s: 1.15 },
        { x: xs + 2.3, z: zs + 0.8, h: peak * 0.48, s: 1.05 },
        { x: xs - 4.6, z: zs - 1.2, h: peak * 0.38, s: 1.0 },
        { x: xs + 4.4, z: zs + 3.2, h: peak * 0.42, s: 1.4 },
        { x: xs - 7.5, z: zs + 2.5, h: peak * 0.45, s: 1.6 },
        { x: xs + 7.2, z: zs - 0.5, h: peak * 0.3, s: 1.1 },
      ];
      const height = (x: number, z: number) => {
        let m = 0;
        for (const k of peaks) {
          const dx = x - k.x;
          const dz = (z - k.z) * 0.8;
          m = Math.max(m, k.h * Math.exp(-(dx * dx + dz * dz) / (2 * k.s * k.s)));
        }
        const r = ridged(x * 0.42 + 7.3, z * 0.42 + 1.9);
        const range = (0.2 + 0.075 * z) * r + 0.22 * ridged(x * 0.15 - 2, z * 0.15);
        return m * (0.86 + 0.22 * r) + range;
      };
      const project = (x: number, y: number, z: number) => ({ x: W / 2 + (x * F) / z, y: horizon + ((camH - y) * F) / z });

      // Terrain: rows evenly spaced on the ground plane in screen space, near to far, with per-column
      // occlusion (a point shows only if it rises above everything in front of it).
      const cols = Math.ceil(W / cell);
      const minY = new Float32Array(cols).fill(H + cell);
      const L = (() => {
        const v = [-0.45, 0.75, -0.5];
        const n = Math.hypot(v[0], v[1], v[2]);
        return v.map((k) => k / n);
      })();
      pts = [];
      const zFar = 18;
      const rowStep = mobile ? cell * 0.35 : cell;
      for (let g = H + cell * 6; g > horizon + 1; g -= rowStep) {
        const z = (camH * F) / (g - horizon);
        if (z > zFar) break;
        const fog = Math.pow(1 - Math.min(1, (z - 1) / zFar), 0.7);
        for (let col = 0; col < cols; col++) {
          const sx = col * cell + cell / 2;
          const x = ((sx - W / 2) * z) / F;
          const h = height(x, z);
          const { y: sy } = project(x, h, z);
          if (sy >= minY[col] - cell * 0.85) continue; // hidden, or too close to the glyph in front
          minY[col] = sy;
          if (sy < 0 || sy > H) continue;
          const e = 0.05;
          const hx = (height(x + e, z) - height(x - e, z)) / (2 * e);
          const hz = (height(x, z + e) - height(x, z - e)) / (2 * e);
          const nl = Math.hypot(hx, 1, hz);
          const diffuse = Math.max(0, (-hx * L[0] + L[1] - hz * L[2]) / nl);
          const lift = Math.min(1, h / peak);
          const bottomFade = Math.min(1, (H - sy) / (H * 0.22));
          const b = Math.min(1, (0.12 + 0.55 * diffuse * diffuse + 0.45 * lift) * fog * bottomFade);
          if (b < 0.06) continue;
          const d = Math.hypot(x - xs, (z - zs) * 0.8);
          pts.push({ x: sx, y: sy, b, d, white: b > 0.66 || (lift > 0.7 && b > 0.42) });
        }
      }

      // Skyline: the top of the terrain per column, to hide the sky behind the mountains.
      skyline = new Path2D();
      skyline.moveTo(0, H);
      for (let col = 0; col < cols; col++) skyline.lineTo(col * cell + cell / 2, Math.min(H, minY[col] + cell * 0.4));
      skyline.lineTo(W, H);
      skyline.closePath();

      const top = project(xs, height(xs, zs), zs);
      summit = { x: top.x, y: top.y };

      // Stations: seven blips on the valley floor in front of the summit.
      stations = [];
      for (let i = 0; i < 7; i++) {
        const z = 3.2 + hash(i, 4) * 2.2;
        const x = xs + (i - 3) * 0.55 + (hash(i, 9) - 0.5) * 0.4;
        const p = project(x, height(x, z), z);
        const col = Math.round((p.x - cell / 2) / cell);
        if (col >= 0 && col < cols && p.y >= minY[col] - cell * 2) stations.push({ x: p.x, y: p.y - cell * 0.6, p: i * 0.9 });
      }

      // Stars above the skyline.
      stars = [];
      const count = Math.round((W * horizon) / 7000);
      for (let i = 0; i < count; i++) {
        const x = hash(i, 1) * W;
        const y = hash(i, 2) * horizon;
        stars.push({ x, y, p: hash(i, 3) * 6.28, s: 0.6 + hash(i, 5) * 1.6, plus: hash(i, 6) > 0.9 });
      }

      // Planet layer.
      const layer = document.createElement("canvas");
      layer.width = W * dpr;
      layer.height = H * dpr;
      const c = layer.getContext("2d")!;
      c.scale(dpr, dpr);
      const R = mobile ? W * 0.5 : Math.min(H * 0.5, W * 0.25);
      const pc = { x: summit.x - R * (mobile ? 0.35 : 0.45), y: summit.y + R * 0.55 };
      c.fillStyle = BG;
      c.beginPath();
      c.arc(pc.x, pc.y, R, 0, Math.PI * 2);
      c.fill();
      const Ls = [-0.62, -0.58, 0.52];
      const step = 4;
      for (let py = pc.y - R; py < pc.y + R; py += step) {
        for (let px = pc.x - R; px < pc.x + R; px += step) {
          const nx = (px - pc.x) / R;
          const ny = (py - pc.y) / R;
          const r2 = nx * nx + ny * ny;
          if (r2 > 1) continue;
          const nz = Math.sqrt(1 - r2);
          const lit = Math.max(0, nx * Ls[0] + ny * Ls[1] + nz * Ls[2]);
          const rim = Math.pow(1 - nz, 4);
          // Lit crescent on the upper-left limb, a faint dotted body elsewhere.
          const b = Math.min(1, Math.pow(lit, 3) * rim * 2.2 + lit * 0.12 + (hash(px, py) > 0.93 ? 0.08 : 0));
          if (b < 0.05) continue;
          c.globalAlpha = Math.min(1, b);
          c.fillStyle = b > 0.5 ? INK : SOFT;
          const s = b > 0.45 ? 2 : 1.4;
          c.fillRect(Math.round(px - s / 2), Math.round(py - s / 2), s, s);
        }
      }
      c.globalAlpha = 1;
      planetLayer = layer;

      // Terrain layer: every visible glyph at its resting brightness.
      const tl = document.createElement("canvas");
      tl.width = W * dpr;
      tl.height = H * dpr;
      const tc = tl.getContext("2d")!;
      tc.scale(dpr, dpr);
      for (const p of pts) glyph(tc, p.x, p.y, p.b, p.white, Math.min(1, 0.3 + p.b * 0.9));
      tc.globalAlpha = 1;
      terrainLayer = tl;
    }

    const start = performance.now();
    let raf = 0;
    let last = 0;
    let visible = true;

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 33) return; // ~30 fps is plenty for this look
      last = now;
      draw((now - start) / 1000);
    }

    function draw(t: number) {
      if (!planetLayer || !terrainLayer || !skyline) return;
      const c = ctx!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = BG;
      c.fillRect(0, 0, W, H);

      // Stars (twinkling), then the planet.
      for (const s of stars) {
        const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * s.s + s.p));
        c.globalAlpha = a * 0.8;
        c.fillStyle = s.plus ? SOFT : INK;
        if (s.plus) {
          c.fillRect(s.x - 3, s.y, 7, 1);
          c.fillRect(s.x, s.y - 3, 1, 7);
        } else c.fillRect(s.x, s.y, 1.2, 1.2);
      }
      c.globalAlpha = 1;
      c.drawImage(planetLayer, 0, 0, W, H);

      // Rings pulsing out of the summit, behind the terrain.
      const spacing = mobile ? 46 : 74;
      const n = 6;
      const off = (t * 16) % spacing;
      for (let k = 0; k < n; k++) {
        const r = spacing * (k + 0.6) + off;
        const fade = Math.min(1, r / spacing) * (1 - r / (spacing * (n + 0.6)));
        if (fade <= 0) continue;
        c.globalAlpha = 0.65 * fade;
        c.fillStyle = k % 2 ? SOFT : INK;
        const step = 8 / r;
        for (let a = Math.PI; a <= Math.PI * 2 + 1e-6; a += step) c.fillRect(summit.x + Math.cos(a) * r, summit.y + Math.sin(a) * r, 1.4, 1.4);
      }

      // Glow around the summit.
      c.globalAlpha = 1;
      const glow = c.createRadialGradient(summit.x, summit.y + 10, 0, summit.x, summit.y + 10, mobile ? 80 : 140);
      glow.addColorStop(0, "rgba(76,125,255,0.38)");
      glow.addColorStop(1, "rgba(76,125,255,0)");
      c.fillStyle = glow;
      c.fillRect(summit.x - 160, summit.y - 150, 320, 300);

      // Hide the sky behind the terrain, then draw the terrain on top.
      c.fillStyle = BG;
      c.fill(skyline);
      c.drawImage(terrainLayer, 0, 0, W, H);

      // Contour waves travelling outward from the summit across the terrain, plus a little flicker.
      const tick = Math.floor(t * 6);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const f = (p.d * 0.85 - t * 0.28) % 1;
        const ff = f < 0 ? f + 1 : f;
        let boost = ff > 0.88 ? (ff - 0.88) / 0.12 : 0;
        boost *= Math.max(0, 1 - p.d / 12);
        const flicker = hash(i, tick) > 0.985 ? 0.35 : 0;
        if (boost < 0.08 && !flicker) continue;
        glyph(c, p.x, p.y, Math.min(1, p.b + boost * 0.6 + flicker), p.b + boost * 0.5 > 0.6, Math.min(1, 0.35 + boost * 0.8 + flicker));
      }

      // Stations: blink, and send a short dotted pulse up toward the target.
      for (const s of stations) {
        const ph = (t * 0.7 + s.p) % 4.2;
        const on = ph < 0.5;
        c.globalAlpha = on ? 1 : 0.55;
        c.fillStyle = on ? INK : SOFT;
        c.fillRect(Math.round(s.x) - 2, Math.round(s.y) - 2, 4, 4);
        if (on) {
          for (let j = 1; j <= 5; j++) {
            c.globalAlpha = (1 - j / 6) * (1 - ph / 0.5);
            c.fillRect(Math.round(s.x) - 1, Math.round(s.y - 4 - j * 6 - ph * 30), 2, 2);
          }
        }
      }

      // Target on the summit: breathing corner brackets, crosshair, and the live reading.
      const cy = summit.y - (mobile ? 22 : 30);
      const half = (mobile ? 14 : 20) + Math.sin(t * 2.2) * 2;
      const arm = mobile ? 7 : 9;
      c.globalAlpha = 1;
      c.fillStyle = INK;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const x = summit.x + sx * half;
        const y = cy + sy * half;
        c.fillRect(Math.min(x, x - sx * arm), y - (sy > 0 ? 1 : 0), arm, 2);
        c.fillRect(x - (sx > 0 ? 1 : 0), Math.min(y, y - sy * arm), 2, arm);
      }
      c.fillRect(summit.x - 7, cy - 1, 14, 2);
      c.fillRect(summit.x - 1, cy - 7, 2, 14);

      const temp = tempRef.current;
      const lx = summit.x + half + 14;
      const flip = lx + 150 > W;
      const tx = flip ? summit.x - half - 14 : lx;
      c.textAlign = flip ? "right" : "left";
      c.textBaseline = "alphabetic";
      c.font = `${mobile ? 22 : 28}px ${pixel}`;
      const label = temp === null ? "— °C" : `${temp.toFixed(1)} °C`;
      const bw = Math.max(c.measureText(label).width, 112) + 16;
      c.globalAlpha = 0.72;
      c.fillStyle = BG;
      c.fillRect(flip ? tx - bw + 8 : tx - 8, cy - 22, bw, mobile ? 48 : 54);
      c.globalAlpha = 1;
      c.font = `11px ${mono}`;
      c.fillStyle = SIGNAL;
      c.fillText("[LONDON · TEMP]", tx, cy - 6);
      c.font = `${mobile ? 22 : 28}px ${pixel}`;
      c.fillStyle = INK;
      c.fillText(label, tx, cy + (mobile ? 18 : 24));
      c.globalAlpha = 1;
    }

    build();
    if (reduced) draw(4);
    else raf = requestAnimationFrame(frame);

    const ro = new ResizeObserver(() => {
      build();
      if (reduced) draw(4);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
