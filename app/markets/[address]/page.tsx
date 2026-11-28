"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { address as toAddress, type Address } from "@solana/kit";
import { fetchMaybeMarket } from "../../generated/isobar";
import { SiteHeader } from "../../components/site-header";
import { TradePanel } from "../../components/trade-panel";
import { Chip, countdown } from "../../components/ui";
import { useNow } from "../../lib/hooks/use-now";
import { ReadoutChart } from "../../components/readout-chart";
import { useCluster } from "../../components/cluster-context";
import { useSolanaClient } from "../../lib/solana-client-context";
import { KIND, STATUS, TOLERANCE_MILLI, formatMilli, formatSol, yesPercent } from "../../lib/isobar";
import { stationLabel } from "../../lib/stations";

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

function parseAddress(raw: string | string[] | undefined): Address | null {
  try {
    return typeof raw === "string" ? toAddress(raw) : null;
  } catch {
    return null;
  }
}

export default function MarketPage() {
  const params = useParams<{ address: string }>();
  const addr = parseAddress(params.address);
  const client = useSolanaClient();
  const { getExplorerUrl } = useCluster();
  const { data, error, isLoading, mutate } = useSWR(addr ? (["market", addr] as const) : null, async () => {
    const acc = await fetchMaybeMarket(client.rpc, addr!, { commitment: "confirmed" });
    return acc.exists ? acc.data : null;
  }, { refreshInterval: 5_000 });

  const m = data ?? null;
  const settled = m?.status === STATUS.RESOLVED;
  const now = useNow();

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10">
        <Link href="/markets" className={`${label} hover:text-foreground`}>
          ← All markets
        </Link>

        {!addr && <p className="font-mono text-sm text-alert">That is not a valid market address.</p>}
        {error && <p className="font-mono text-sm text-alert">Could not load the market: {String(error.message ?? error)}</p>}
        {isLoading && <p className="font-mono text-sm text-muted-foreground">Reading the market from devnet…</p>}
        {addr && data === null && <p className="font-mono text-sm text-muted-foreground">No isobar market at this address.</p>}

        {m && addr && (
          <header className="grid gap-4 border-b border-border-low pb-6 md:grid-cols-[1fr_auto] md:items-end">
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <Chip>London</Chip>
                <Chip>{m.kind === KIND.NUMERIC ? "Temperature" : "Yes / No"}</Chip>
                {m.status === STATUS.OPEN && now < Number(m.closeTs) && <Chip tone="live">Closes in {countdown(Number(m.closeTs) - now)}</Chip>}
                {m.status === STATUS.OPEN && now >= Number(m.closeTs) && <Chip tone="live">Reporting {m.reports.length}/{m.minReports}</Chip>}
                {settled && <Chip tone="signal">Settled</Chip>}
                {m.status === STATUS.VOID && <Chip>Void · refunded</Chip>}
              </div>
              <h1 className="max-w-2xl text-2xl font-medium leading-snug tracking-tight md:text-3xl">{m.question}</h1>
            </div>
            <div className="grid justify-items-start md:justify-items-end">
              {settled && m.outcome.__option === "Some" ? (
                <>
                  <span className={`font-pixel text-5xl ${m.outcome.value ? "text-signal-soft" : "text-alert"}`}>{m.outcome.value ? "YES" : "NO"}</span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Median {formatMilli(m.resolvedValue)}</span>
                </>
              ) : (
                <>
                  <span className="font-pixel text-5xl text-signal-soft">{yesPercent(m)}%</span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">chance of YES</span>
                </>
              )}
            </div>
          </header>
        )}

        {m && addr && (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="grid content-start gap-8">
              <section className="grid gap-3 border border-border bg-card p-5">
                <span className={label}>Settlement / {m.kind === KIND.NUMERIC ? "median of sensors" : "majority of people"}</span>
                {m.kind === KIND.NUMERIC ? (
                  <ReadoutChart
                    reports={m.reports}
                    threshold={m.threshold}
                    median={settled ? m.resolvedValue : null}
                    tolerance={TOLERANCE_MILLI}
                  />
                ) : (
                  <p className="text-muted">Binary market: settles on the majority answer of human reporters.</p>
                )}
              </section>

              <section className="grid gap-2">
                <span className={label}>Reports ({m.reports.length}/{m.minReports} needed)</span>
                <div className="overflow-x-auto border border-border">
                  <table className="w-full min-w-[520px] font-mono text-xs">
                    <tbody>
                      {m.reports.length === 0 && (
                        <tr>
                          <td className="px-4 py-4 text-muted-foreground">No reports yet. Stations report after close.</td>
                        </tr>
                      )}
                      {m.reports.map((r) => {
                        const l = stationLabel(r.reporter);
                        const diff = settled ? Number(r.value - m.resolvedValue) / 1000 : null;
                        const off = diff !== null && Math.abs(diff) > Number(TOLERANCE_MILLI) / 1000;
                        return (
                          <tr key={r.reporter} className="border-b border-border-low last:border-0">
                            <td className="px-4 py-3">
                              <a href={getExplorerUrl(`/address/${r.reporter}`)} target="_blank" rel="noopener noreferrer" className="hover:text-signal-soft">
                                {l.id} <span className="text-muted">{l.area}</span>
                              </a>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              {m.kind === KIND.NUMERIC ? formatMilli(r.value) : r.value === 1n ? "Yes" : "No"}
                            </td>
                            <td className={`px-4 py-3 text-right tabular-nums ${off ? "text-alert" : "text-muted-foreground"}`}>
                              {diff === null ? "—" : `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} from median${off ? " · slashed" : ""}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="grid grid-cols-2 gap-px border border-border bg-border-low md:grid-cols-4">
                {[
                  ["Close", new Date(Number(m.closeTs) * 1000).toISOString().slice(11, 16) + " UTC"],
                  ["Pool", `${formatSol(m.yesPool + m.noPool, 3)} SOL`],
                  ["Fee to reporters", m.fee > 0n ? `${formatSol(m.fee, 4)} SOL` : "2%"],
                  ["Cell (H3 r5)", m.cell.toString(16).slice(0, 9)],
                ].map(([k, v]) => (
                  <div key={k} className="grid gap-1 bg-card p-3">
                    <span className={label}>{k}</span>
                    <span className="font-mono text-sm tabular-nums">{v}</span>
                  </div>
                ))}
              </section>

              <a href={getExplorerUrl(`/address/${addr}`)} target="_blank" rel="noopener noreferrer" className={`${label} hover:text-foreground`}>
                Market account on Solana Explorer ↗
              </a>
            </div>

            <aside className="grid content-start gap-3 lg:sticky lg:top-6">
              <span className={label}>Trade</span>
              <div className="border border-border bg-card">
                <TradePanel address={addr} market={m} onDone={() => mutate()} />
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
