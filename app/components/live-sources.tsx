"use client";

import useSWR from "swr";
import type { LiveReading } from "../lib/sources";
import { medianOf } from "../lib/sources";
import { STATION_LABELS } from "../lib/stations";
import { MARKET_TOLERANCE_MILLI } from "../lib/isobar";

type Payload = { cell: string; fetchedAt: string; readings: LiveReading[] };

const TOL = Number(MARKET_TOLERANCE_MILLI) / 1000;
const th = "px-4 py-3 font-normal";

function age(iso: string | null, now: number) {
  if (!iso) return "—";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return m < 1 ? "now" : m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
}

/** Real stations in the market cell, read live from WeatherXM and Sensor.Community. */
export function LiveSources() {
  const { data, error } = useSWR<Payload>("/api/sources", (u: string) => fetch(u).then((r) => r.json()), { refreshInterval: 60_000 });
  const bridged = new Map(Object.values(STATION_LABELS).filter((l) => l.url).map((l) => [l.url!, l.id]));

  if (error || (data && !data.readings)) return <p className="font-mono text-sm text-alert">Could not reach the live sources.</p>;
  if (!data) return <p className="font-mono text-sm text-muted-foreground">Reading WeatherXM and Sensor.Community…</p>;

  const now = Date.parse(data.fetchedAt);
  const rows = data.readings.map((r) => ({ ...r, bridge: bridged.get(r.url) ?? null }));
  const median = medianOf(rows.filter((r) => r.bridge && r.tempC != null).map((r) => r.tempC!));
  const sorted = [...rows].sort((a, b) => Number(!!b.bridge) - Number(!!a.bridge) || (a.bridge ?? a.name).localeCompare(b.bridge ?? b.name));
  const live = rows.filter((r) => r.tempC != null).length;

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Live sources · cell {data.cell.slice(0, 9)}</span>
          <p className="max-w-2xl text-sm text-muted">
            Real stations inside the market cell, read from their public APIs now. Bridged stations report on-chain at every
            close, signed with their own device key; the median of those is what a market would settle on right now.
          </p>
        </div>
        <div className="text-right">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Median of bridged</span>
          <p className="font-pixel-round text-3xl">{median == null ? "—" : `${median.toFixed(2)} °C`}</p>
        </div>
      </div>
      <div className="overflow-x-auto border border-border">
        <table className="w-full min-w-[760px] font-mono text-xs">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              <th className={th}>Station</th>
              <th className={th}>Source</th>
              <th className={th}>Hardware</th>
              <th className={`${th} text-right`}>Reading</th>
              <th className={`${th} text-right`}>Age</th>
              <th className={`${th} text-right`}>Vs median</th>
              <th className={th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const dev = r.tempC != null && median != null ? r.tempC - median : null;
              const off = dev != null && Math.abs(dev) > TOL;
              return (
                <tr key={`${r.source}:${r.id}`} className="border-b border-border-low last:border-0">
                  <td className="px-4 py-3">
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="hover:text-signal-soft">
                      <span className="text-foreground">{r.bridge ?? "—"}</span> <span className="text-muted">{r.name}</span>
                    </a>
                  </td>
                  <td className="px-4 py-3 text-muted">{r.source === "weatherxm" ? "WeatherXM" : "Sensor.Community"}</td>
                  <td className="px-4 py-3 text-muted">{r.hardware ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.tempC == null ? "—" : `${r.tempC.toFixed(2)} °C`}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted">{age(r.observedAt, now)}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${dev == null ? "text-muted-foreground" : off ? "text-alert" : "text-signal-soft"}`}>
                    {dev == null ? "—" : `${dev >= 0 ? "+" : ""}${dev.toFixed(2)}`}
                  </td>
                  <td className={`px-4 py-3 ${r.tempC == null ? "text-muted-foreground" : off ? "text-alert" : "text-muted"}`}>
                    {r.tempC == null ? "No fresh reading" : !r.bridge ? "In cell, not bridged" : off ? `Outside ±${TOL.toFixed(1)} °C, would be slashed` : "In consensus"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="font-mono text-xs text-muted-foreground">
        {live} of {rows.length} stations reporting · Data: WeatherXM public API, Sensor.Community (open data) · refreshed every minute
      </p>
    </section>
  );
}
