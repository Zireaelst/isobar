"use client";

import { cellToBoundary, gridDisk } from "h3-js";
import type { ReporterWithAddress } from "../lib/isobar";
import { REPORTER_KIND } from "../lib/isobar";
import { stationLabel } from "../lib/stations";

const W = 720;
const H = 420;
const PAD = 24;

type Props = { reporters: ReporterWithAddress[] };

/**
 * Coverage: the H3 cells that have staked reporters, their neighbours (where coverage grows next), and
 * each known station's position. Focuses on the busiest cell; other covered cells are listed below.
 */
export function CoverageMap({ reporters }: Props) {
  const byCell = new Map<string, ReporterWithAddress[]>();
  for (const r of reporters) {
    const c = r.data.cell.toString(16);
    byCell.set(c, [...(byCell.get(c) ?? []), r]);
  }
  const cells = [...byCell.entries()].sort((a, b) => b[1].length - a[1].length);
  if (cells.length === 0) return null;
  const [focus, focusReporters] = cells[0];

  const ring = gridDisk(focus, 1);
  const polys = ring.map((c) => ({ cell: c, pts: cellToBoundary(c) }));
  const sensors = focusReporters.filter((r) => r.data.kind === REPORTER_KIND.SENSOR);
  const humans = focusReporters.length - sensors.length;
  const located = sensors.map((r) => ({ r, l: stationLabel(r.address) })).filter((x) => x.l.lat !== undefined);
  // Fit the view to the stations when we know where they are, else to the cell and its neighbours.
  const fitLats = located.length >= 2 ? located.map((x) => x.l.lat!) : polys.flatMap((p) => p.pts.map(([la]) => la));
  const fitLons = located.length >= 2 ? located.map((x) => x.l.lon!) : polys.flatMap((p) => p.pts.map(([, lo]) => lo));
  const padLa = (Math.max(...fitLats) - Math.min(...fitLats)) * (located.length >= 2 ? 0.35 : 0);
  const padLo = (Math.max(...fitLons) - Math.min(...fitLons)) * (located.length >= 2 ? 0.6 : 0);
  const [minLa, maxLa, minLo, maxLo] = [
    Math.min(...fitLats) - padLa,
    Math.max(...fitLats) + padLa,
    Math.min(...fitLons) - padLo,
    Math.max(...fitLons) + padLo,
  ];
  const k = Math.cos(((minLa + maxLa) / 2) * (Math.PI / 180));
  const sx = (W - PAD * 2) / ((maxLo - minLo) * k);
  const sy = (H - PAD * 2) / (maxLa - minLa);
  const s = Math.min(sx, sy);
  const ox = (W - (maxLo - minLo) * k * s) / 2;
  const oy = (H - (maxLa - minLa) * s) / 2;
  const project = (la: number, lo: number) => [ox + (lo - minLo) * k * s, oy + (maxLa - la) * s] as const;
  const path = (pts: number[][]) => pts.map(([la, lo], i) => `${i ? "L" : "M"}${project(la, lo).join(",")}`).join(" ") + "Z";

  return (
    <figure className="grid gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-hidden border border-border bg-card" role="img" aria-label="Coverage map of reporter cells">
        {/* dot grid */}
        {Array.from({ length: Math.floor(W / 16) }, (_, i) =>
          Array.from({ length: Math.floor(H / 16) }, (_, j) => <rect key={`${i}-${j}`} x={i * 16 + 8} y={j * 16 + 8} width={1} height={1} fill="var(--border)" />)
        )}
        {polys.map((p) => {
          const active = byCell.has(p.cell);
          return (
            <path
              key={p.cell}
              d={path(p.pts)}
              fill={active ? "var(--signal)" : "transparent"}
              fillOpacity={active ? 0.12 : 0}
              stroke={active ? "var(--signal)" : "var(--border)"}
              strokeWidth={active ? 2 : 1}
              strokeDasharray={active ? undefined : "2 4"}
            />
          );
        })}
        {located.map(({ r, l }) => {
          const [x, y] = project(l.lat!, l.lon!);
          const healthy = r.data.reports === 0 || r.data.correct / r.data.reports >= 0.8;
          return (
            <g key={r.address}>
              <title>{`${l.id} ${l.area}${l.source ? ` (${l.source})` : ""} · ${r.data.reports} reports`}</title>
              <rect
                x={x - 6}
                y={y - 6}
                width={12}
                height={12}
                fill={!healthy ? "var(--alert)" : l.source ? "var(--signal)" : "var(--foreground)"}
                fillOpacity={l.simulated ? 0.35 : 1}
              />
              {!l.simulated && (
                <text x={x + 10} y={y + 4} fontSize={11} fill={healthy ? "var(--muted)" : "var(--alert)"} fontFamily="var(--font-geist-mono)">
                  {l.source ? l.id : l.area.toUpperCase()}
                </text>
              )}
            </g>
          );
        })}
        <text x={PAD} y={H - PAD / 2} fontSize={10} fill="var(--muted-foreground)" fontFamily="var(--font-geist-mono)">
          H3 RES 5 · CELL {focus.slice(0, 9)} · {sensors.length} STATIONS · {humans} PEOPLE · BLUE = REAL STATION · FADED = SIMULATED · DASHED = NEXT CELLS
        </text>
      </svg>
      {cells.length > 1 && (
        <figcaption className="flex flex-wrap gap-2 font-mono text-[11px] text-muted-foreground">
          Also covered:
          {cells.slice(1).map(([c, rs]) => (
            <span key={c} className="border border-border px-2 py-0.5">
              {c.slice(0, 9)} · {rs.length}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
