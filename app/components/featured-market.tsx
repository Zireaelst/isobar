"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { useSolanaClient } from "../lib/solana-client-context";
import { useNow } from "../lib/hooks/use-now";
import { KIND, STATUS, TOLERANCE_MILLI, fetchMarkets, formatMilli, formatSol, yesPercent } from "../lib/isobar";
import { STATION_LABELS, stationLabel } from "../lib/stations";
import { Chip, Modal, Skeleton, countdown } from "./ui";
import { TradePanel } from "./trade-panel";

const SENSORS = Object.entries(STATION_LABELS).filter(([, v]) => v.id.startsWith("ST-"));

/**
 * Hero terminal: the market the network is working on right now (live first, else the latest settled),
 * with each station's report appearing as it lands on-chain.
 */
export function FeaturedMarket() {
  const client = useSolanaClient();
  const now = useNow();
  const [side, setSide] = useState<boolean | null>(null);
  const { data, mutate } = useSWR(["markets", "featured"] as const, () => fetchMarkets(client), { refreshInterval: 5_000 });

  const live = (data ?? []).find((m) => m.data.status === STATUS.OPEN && m.data.kind === KIND.NUMERIC);
  const pick = live ?? (data ?? []).find((m) => m.data.kind === KIND.NUMERIC);

  if (!data) {
    return (
      <div className="grid gap-4 border border-border bg-background/70 p-5 backdrop-blur-md">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (!pick) return null;

  const m = pick.data;
  const open = m.status === STATUS.OPEN && now < Number(m.closeTs);
  const settled = m.status === STATUS.RESOLVED;
  const pct = yesPercent(m);
  const reports = new Map(m.reports.map((r) => [r.reporter as string, r.value]));

  return (
    <div className="grid border border-border bg-background/75 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-border-low px-4 py-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          MKT-{String(m.marketId).slice(-4)} / London / Temp
        </span>
        {open ? (
          <Chip tone="live">{countdown(Number(m.closeTs) - now)}</Chip>
        ) : settled ? (
          <Chip tone="signal">Settled</Chip>
        ) : (
          <Chip tone="live">Reporting</Chip>
        )}
      </div>

      <div className="grid gap-3 px-4 pt-4">
        <Link href={`/markets/${pick.address}`} className="text-[15px] font-medium leading-snug hover:text-signal-soft">
          {m.question}
        </Link>
        <div className="flex items-end justify-between">
          {settled && m.outcome.__option === "Some" ? (
            <span className={`font-pixel text-4xl ${m.outcome.value ? "text-signal-soft" : "text-alert"}`}>{m.outcome.value ? "YES" : "NO"}</span>
          ) : (
            <span className="font-pixel text-4xl tabular-nums text-signal-soft">
              {pct}% <small className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">chance</small>
            </span>
          )}
          <span className="font-mono text-[11px] text-muted-foreground">{formatSol(m.yesPool + m.noPool)} SOL vol.</span>
        </div>
        <div className="flex h-1 bg-alert/30">
          <div className="bg-signal transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="grid gap-1 px-4 py-4 font-mono text-[11px]">
        <span className="pb-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          Station quorum · {m.reports.length}/{SENSORS.length} reported · k = {m.minReports}
        </span>
        {SENSORS.map(([reporter, l]) => {
          const v = reports.get(reporter);
          const off = settled && v !== undefined && (v - m.resolvedValue > TOLERANCE_MILLI || m.resolvedValue - v > TOLERANCE_MILLI);
          return (
            <div key={reporter} className="grid grid-cols-[14px_64px_1fr_auto] items-center gap-2">
              <span className={`h-1.5 w-1.5 ${v === undefined ? (open ? "bg-border" : "animate-pulse bg-alert") : off ? "bg-alert" : "bg-signal"}`} />
              <span className="text-muted-foreground">{l.id}</span>
              <span className="truncate text-muted">{stationLabel(reporter).area}</span>
              <span className={`tabular-nums ${off ? "text-alert" : v === undefined ? "text-muted-foreground" : "text-foreground"}`}>
                {v === undefined ? (open ? "waiting for close" : "reporting…") : `${formatMilli(v)}${off ? " · slashed" : ""}`}
              </span>
            </div>
          );
        })}
        {settled && (
          <div className="mt-1 grid grid-cols-[14px_64px_1fr_auto] items-center gap-2 border-t border-border-low pt-2 text-foreground">
            <span className="h-1.5 w-1.5 bg-signal" />
            <span>MEDIAN</span>
            <span className="text-muted">settled on-chain</span>
            <span className="tabular-nums text-signal-soft">{formatMilli(m.resolvedValue)}</span>
          </div>
        )}
      </div>

      {open && (
        <div className="grid grid-cols-2 gap-px border-t border-border-low bg-border-low">
          <button onClick={() => setSide(true)} className="bg-background/80 py-3 font-mono text-xs uppercase tracking-[0.12em] text-signal-soft hover:bg-signal hover:text-background">
            Buy Yes {pct}¢
          </button>
          <button onClick={() => setSide(false)} className="bg-background/80 py-3 font-mono text-xs uppercase tracking-[0.12em] text-alert hover:bg-alert hover:text-background">
            Buy No {100 - pct}¢
          </button>
        </div>
      )}

      <Modal open={side !== null} onClose={() => setSide(null)} title="Trade">
        <div className="border-b border-border-low px-5 pt-4 pb-3">
          <p className="text-[15px] font-medium leading-snug">{m.question}</p>
        </div>
        {side !== null && <TradePanel address={pick.address} market={m} initialSide={side} onDone={() => mutate()} />}
      </Modal>
    </div>
  );
}
