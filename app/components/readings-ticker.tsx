"use client";

import useSWR from "swr";
import { useSolanaClient } from "../lib/solana-client-context";
import { KIND, STATUS, TOLERANCE_MILLI, fetchMarkets, formatMilli } from "../lib/isobar";
import { stationLabel } from "../lib/stations";

type Item = { text: string; tone: "ink" | "signal" | "alert" };

/** A stock-ticker style strip of real readings and settlements from the chain. */
export function ReadingsTicker() {
  const client = useSolanaClient();
  const { data } = useSWR(["markets", "ticker"] as const, () => fetchMarkets(client), { refreshInterval: 30_000 });

  const items: Item[] = [];
  for (const { data: m } of (data ?? []).slice(0, 4)) {
    const id = `MKT-${String(m.marketId).slice(-4)}`;
    if (m.status === STATUS.RESOLVED && m.outcome.__option === "Some") {
      items.push({ text: `${id} SETTLED ${m.outcome.value ? "YES" : "NO"} · MEDIAN ${formatMilli(m.resolvedValue)}`, tone: "signal" });
    } else if (m.status === STATUS.OPEN) {
      items.push({ text: `${id} OPEN · ${m.question.toUpperCase()}`, tone: "ink" });
    }
    if (m.kind !== KIND.NUMERIC) continue;
    for (const r of m.reports) {
      const off = m.status === STATUS.RESOLVED && (r.value - m.resolvedValue > TOLERANCE_MILLI || m.resolvedValue - r.value > TOLERANCE_MILLI);
      const l = stationLabel(r.reporter);
      items.push({ text: `${l.id} ${l.area.toUpperCase()} ${formatMilli(r.value)}${off ? " · SLASHED" : ""}`, tone: off ? "alert" : "ink" });
    }
  }
  if (items.length === 0) return <div className="h-10 border-y border-border-low" />;

  const row = (key: string) => (
    <div key={key} className="flex shrink-0 items-center gap-8 pr-8" aria-hidden={key === "b"}>
      {items.map((it, i) => (
        <span
          key={i}
          className={`whitespace-nowrap font-mono text-[11px] tracking-[0.12em] ${
            it.tone === "signal" ? "text-signal-soft" : it.tone === "alert" ? "text-alert" : "text-muted"
          }`}
        >
          <span className="mr-3 text-border">▪</span>
          {it.text}
        </span>
      ))}
    </div>
  );

  return (
    <div className="relative overflow-hidden border-y border-border-low bg-card/60 py-3" aria-label="Latest readings">
      <div className="ticker-track flex w-max">
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}
