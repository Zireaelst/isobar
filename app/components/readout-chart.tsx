"use client";

import type { ReportEntry } from "../generated/isobar";
import { stationLabel } from "../lib/stations";

type Props = {
  reports: ReportEntry[];
  /** Milli-units (e.g. 9500 = 9.5 °C). */
  threshold: bigint;
  /** Settled median in milli-units, or null while the market is open. */
  median: bigint | null;
  tolerance: bigint;
  unit?: string;
};

const W = 720;
const H = 220;
const PAD_X = 36;
const AXIS_Y = 172;
const CELL = 10;

/**
 * The settlement, drawn: every report on a temperature axis, the threshold, the median the market
 * settled on and the tolerance band around it. Reports outside the band are the ones that got slashed.
 */
export function ReadoutChart({ reports, threshold, median, tolerance, unit = "°C" }: Props) {
  const values = reports.map((r) => Number(r.value) / 1000);
  const th = Number(threshold) / 1000;
  const med = median === null ? null : Number(median) / 1000;
  const tol = Number(tolerance) / 1000;
  const lo = Math.floor(Math.min(th, ...values, med ?? th) - 1);
  const hi = Math.ceil(Math.max(th, ...values, med ?? th) + 1);
  const x = (v: number) => PAD_X + ((v - lo) / (hi - lo || 1)) * (W - PAD_X * 2);
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

  // Stack reports that land on the same pixel column.
  const used = new Map<number, number>();
  const dots = reports.map((r, i) => {
    const v = values[i];
    const col = Math.round(x(v) / CELL);
    const level = used.get(col) ?? 0;
    used.set(col, level + 1);
    const off = med !== null && Math.abs(v - med) > tol;
    return { r, v, cx: col * CELL, cy: AXIS_Y - 20 - level * (CELL + 4), off, label: stationLabel(r.reporter) };
  });

  return (
    <figure className="grid gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Reports, threshold and median on a temperature axis">
        {/* pixel grid */}
        {Array.from({ length: Math.floor(W / 20) }, (_, i) =>
          Array.from({ length: Math.floor(AXIS_Y / 20) }, (_, j) => (
            <rect key={`${i}-${j}`} x={i * 20 + 10} y={j * 20 + 10} width={1} height={1} fill="var(--border)" />
          ))
        )}

        {/* tolerance band */}
        {med !== null && (
          <rect x={x(med - tol)} y={24} width={x(med + tol) - x(med - tol)} height={AXIS_Y - 24} fill="var(--signal)" opacity={0.1} />
        )}

        {/* threshold */}
        <line x1={x(th)} x2={x(th)} y1={24} y2={AXIS_Y} stroke="var(--muted)" strokeDasharray="3 4" />
        <text x={x(th) + 6} y={36} fill="var(--muted)" fontSize={11} fontFamily="var(--font-geist-mono)">
          THRESHOLD {th.toFixed(1)}
        </text>

        {/* median */}
        {med !== null && (
          <>
            <line x1={x(med)} x2={x(med)} y1={24} y2={AXIS_Y} stroke="var(--signal)" strokeWidth={2} />
            <text x={x(med) + 6} y={54} fill="var(--signal-soft)" fontSize={11} fontFamily="var(--font-geist-mono)">
              MEDIAN {med.toFixed(2)}
            </text>
          </>
        )}

        {/* reports */}
        {dots.map((d) => (
          <g key={d.r.reporter}>
            <rect
              x={d.cx - CELL / 2}
              y={d.cy - CELL / 2}
              width={CELL}
              height={CELL}
              fill={d.off ? "var(--alert)" : med !== null ? "var(--signal-soft)" : "var(--foreground)"}
            />
            {d.off && (
              <text x={d.cx + 10} y={d.cy + 4} fill="var(--alert)" fontSize={11} fontFamily="var(--font-geist-mono)">
                {d.label.area} · slashed
              </text>
            )}
          </g>
        ))}

        {/* axis */}
        <line x1={PAD_X} x2={W - PAD_X} y1={AXIS_Y} y2={AXIS_Y} stroke="var(--border)" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={AXIS_Y} y2={AXIS_Y + 5} stroke="var(--border)" />
            <text x={x(t)} y={AXIS_Y + 20} textAnchor="middle" fill="var(--muted-foreground)" fontSize={11} fontFamily="var(--font-geist-mono)">
              {t}
            </text>
          </g>
        ))}
        <text x={W - PAD_X} y={AXIS_Y + 38} textAnchor="end" fill="var(--muted-foreground)" fontSize={10} fontFamily="var(--font-geist-mono)">
          {unit}
        </text>
      </svg>
      <figcaption className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        {med === null
          ? `${reports.length} report${reports.length === 1 ? "" : "s"} in · waiting for quorum`
          : `Band = median ± ${tol.toFixed(1)} ${unit} · outside the band loses stake`}
      </figcaption>
    </figure>
  );
}
