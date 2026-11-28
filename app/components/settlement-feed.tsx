"use client";

import Link from "next/link";
import useSWR from "swr";
import { useSolanaClient } from "../lib/solana-client-context";
import { KIND, STATUS, TOLERANCE_MILLI, fetchMarkets, formatMilli } from "../lib/isobar";

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

/** The latest markets the network settled, straight from the chain. */
export function SettlementFeed() {
  const client = useSolanaClient();
  const { data } = useSWR(["markets", "feed"] as const, () => fetchMarkets(client), { refreshInterval: 15_000 });
  const settled = (data ?? []).filter((m) => m.data.status !== STATUS.OPEN).slice(0, 4);
  if (data && settled.length === 0) return null;

  return (
    <section className="mx-auto grid max-w-6xl gap-4 px-5 py-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-3">
          <span className={label}>(03) Settled on devnet</span>
          <h2 className="font-pixel-round text-3xl md:text-4xl">Readouts, not opinions.</h2>
        </div>
        <Link href="/markets" className={`${label} hover:text-foreground`}>
          All markets →
        </Link>
      </div>
      <div className="grid border border-border">
        {!data && <p className="px-4 py-6 font-mono text-sm text-muted-foreground">Reading the chain…</p>}
        {settled.map(({ address, data: m }) => {
          const outcome = m.outcome.__option === "Some" ? m.outcome.value : null;
          const slashed =
            m.kind === KIND.NUMERIC && m.status === STATUS.RESOLVED
              ? m.reports.filter((r) => r.value - m.resolvedValue > TOLERANCE_MILLI || m.resolvedValue - r.value > TOLERANCE_MILLI).length
              : 0;
          return (
            <Link
              key={address}
              href={`/markets/${address}`}
              className="grid gap-2 border-b border-border-low px-4 py-4 last:border-0 hover:bg-card md:grid-cols-[1fr_auto_auto_auto] md:items-center md:gap-6"
            >
              <span className="text-sm">{m.question}</span>
              <span className="font-mono text-xs text-muted">
                {m.reports.length} reports{m.kind === KIND.NUMERIC && m.status === STATUS.RESOLVED ? ` · median ${formatMilli(m.resolvedValue)}` : ""}
              </span>
              <span className={`font-mono text-xs ${slashed ? "text-alert" : "text-muted-foreground"}`}>
                {slashed ? `${slashed} slashed` : "no slashing"}
              </span>
              <span className="font-pixel text-lg text-signal-soft">
                {m.status === STATUS.VOID ? "VOID" : outcome ? "YES" : "NO"}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
