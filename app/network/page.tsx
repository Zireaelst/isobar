"use client";

import useSWR from "swr";
import { SiteHeader } from "../components/site-header";
import { useCluster } from "../components/cluster-context";
import { useSolanaClient } from "../lib/solana-client-context";
import { REPORTER_KIND, fetchReporters, formatSol } from "../lib/isobar";
import { stationLabel } from "../lib/stations";
import { Stat } from "../components/ui";
import { CoverageMap } from "../components/coverage-map";
import { LiveSources } from "../components/live-sources";

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

export default function NetworkPage() {
  const client = useSolanaClient();
  const { getExplorerUrl } = useCluster();
  const { data, error, isLoading } = useSWR(["reporters"] as const, () => fetchReporters(client), { refreshInterval: 15_000 });

  const rows = (data ?? [])
    .map((r) => ({ ...r, label: stationLabel(r.address) }))
    .sort((a, b) => a.data.kind - b.data.kind || a.label.id.localeCompare(b.label.id));
  const sensors = rows.filter((r) => r.data.kind === REPORTER_KIND.SENSOR).length;

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10">
        <div className="grid gap-3">
          <span className={label}>(04) Network / Reporters</span>
          <h1 className="font-pixel-round text-4xl leading-tight">
            Every reading has a source.
          </h1>
          <p className="max-w-xl text-muted">
            {data ? `${sensors} sensor stations and ${rows.length - sensors} people` : "Reporters"} have stake on the line.
            Real WeatherXM and Sensor.Community stations are bridged in with their own device keys. Accuracy is the share of
            their reports that matched the final consensus.
          </p>
        </div>

        {data && (
          <section className="grid grid-cols-2 gap-px border border-border bg-border-low md:grid-cols-4">
            <Stat label="Sensor stations" value={sensors} />
            <Stat label="People" value={rows.length - sensors} />
            <Stat label="Total stake" value={formatSol(rows.reduce((a, r) => a + r.data.stake, 0n), 3)} unit="SOL" />
            <Stat
              label="Slashed so far"
              value={formatSol(rows.reduce((a, r) => a + r.data.slashed, 0n), 4)}
              unit="SOL"
              tone="alert"
            />
          </section>
        )}

        {data && <CoverageMap reporters={data} />}

        <LiveSources />

        {error && <p className="font-mono text-sm text-alert">Could not load reporters: {String(error.message ?? error)}</p>}
        {isLoading && <p className="font-mono text-sm text-muted-foreground">Reading reporters from devnet…</p>}

        {data && (
          <div className="overflow-x-auto border border-border">
            <table className="w-full min-w-[720px] font-mono text-xs">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  <th className="px-4 py-3 font-normal">Reporter</th>
                  <th className="px-4 py-3 font-normal">Type</th>
                  <th className="px-4 py-3 font-normal">Cell</th>
                  <th className="px-4 py-3 text-right font-normal">Stake</th>
                  <th className="px-4 py-3 text-right font-normal">Reports</th>
                  <th className="px-4 py-3 text-right font-normal">Accuracy</th>
                  <th className="px-4 py-3 text-right font-normal">Unclaimed</th>
                  <th className="px-4 py-3 text-right font-normal">Slashed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const acc = r.data.reports ? Math.round((r.data.correct / r.data.reports) * 100) : null;
                  return (
                    <tr key={r.address} className="border-b border-border-low last:border-0">
                      <td className="px-4 py-3">
                        <a
                          href={getExplorerUrl(`/address/${r.address}`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-signal-soft"
                        >
                          <span className="text-foreground">{r.label.id}</span>{" "}
                          <span className="text-muted">{r.label.area}</span>
                        </a>
                        {r.label.source && (
                          <a href={r.label.url} target="_blank" rel="noopener noreferrer" className="ml-2 border border-signal/40 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-signal-soft hover:border-signal">
                            {r.label.source}
                          </a>
                        )}
                        {r.label.simulated && (
                          <span className="ml-2 border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Simulated</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">{r.data.kind === REPORTER_KIND.SENSOR ? "Sensor" : "Human"}</td>
                      <td className="px-4 py-3 text-muted">{r.data.cell.toString(16).slice(0, 7)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatSol(r.data.stake, 4)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.data.reports}</td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${acc === null ? "text-muted-foreground" : acc >= 80 ? "text-signal-soft" : "text-alert"}`}
                      >
                        {acc === null ? "—" : `${acc}%`}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatSol(r.data.rewardsOwed, 4)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${r.data.slashed > 0n ? "text-alert" : "text-muted-foreground"}`}>
                        {formatSol(r.data.slashed, 4)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="font-mono text-xs text-muted-foreground">All amounts in SOL. Data read directly from the isobar program on devnet.</p>
      </main>
    </div>
  );
}
