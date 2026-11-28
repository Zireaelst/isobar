"use client";

import { useState } from "react";
import Link from "next/link";
import type { Address } from "@solana/kit";
import type { Market } from "../generated/isobar";
import { useNow } from "../lib/hooks/use-now";
import { KIND, STATUS, TOLERANCE_MILLI, formatMilli, formatSol, yesPercent } from "../lib/isobar";
import { Chip, Modal, countdown } from "./ui";
import { TradePanel } from "./trade-panel";

/** A market at a glance: chance, volume, time left, and one tap to trade either side. */
export function MarketCard({ address, market: m, onChanged }: { address: Address; market: Market; onChanged: () => void }) {
  const now = useNow();
  const [tradeSide, setTradeSide] = useState<boolean | null>(null);
  const pct = yesPercent(m);
  const live = m.status === STATUS.OPEN && now < Number(m.closeTs);
  const reporting = m.status === STATUS.OPEN && !live;
  const settled = m.status === STATUS.RESOLVED;
  const outcome = m.outcome.__option === "Some" ? m.outcome.value : null;
  const volume = m.yesPool + m.noPool;
  const slashed =
    settled && m.kind === KIND.NUMERIC
      ? m.reports.filter((r) => r.value - m.resolvedValue > TOLERANCE_MILLI || m.resolvedValue - r.value > TOLERANCE_MILLI).length
      : 0;

  return (
    <article className="group grid content-between gap-4 border border-border bg-card p-4 transition-colors hover:border-muted-foreground">
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Chip>London</Chip>
            <Chip>{m.kind === KIND.NUMERIC ? "Temperature" : "Yes / No"}</Chip>
          </div>
          {live && <Chip tone="live">{countdown(Number(m.closeTs) - now)}</Chip>}
          {reporting && <Chip tone="live">Reporting {m.reports.length}/{m.minReports}</Chip>}
          {settled && <Chip tone="signal">Settled</Chip>}
          {m.status === STATUS.VOID && <Chip>Void · refunded</Chip>}
        </div>

        <Link href={`/markets/${address}`} className="flex items-start justify-between gap-4">
          <h3 className="text-[17px] font-medium leading-snug tracking-tight group-hover:text-signal-soft">{m.question}</h3>
          {!settled && m.status !== STATUS.VOID && (
            <div className="grid shrink-0 justify-items-end">
              <span className="font-pixel text-3xl tabular-nums text-signal-soft">{pct}%</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">chance</span>
            </div>
          )}
        </Link>

        <div className="flex h-1 bg-alert/30" aria-hidden="true">
          <div className="bg-signal" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {live ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setTradeSide(true)}
            className="flex items-center justify-between bg-signal/15 px-3 py-2.5 font-mono text-xs uppercase tracking-[0.12em] text-signal-soft ring-1 ring-inset ring-signal/40 transition-colors hover:bg-signal hover:text-background"
          >
            <span>Yes</span>
            <span className="tabular-nums">{pct}¢</span>
          </button>
          <button
            onClick={() => setTradeSide(false)}
            className="flex items-center justify-between bg-alert/10 px-3 py-2.5 font-mono text-xs uppercase tracking-[0.12em] text-alert ring-1 ring-inset ring-alert/30 transition-colors hover:bg-alert hover:text-background"
          >
            <span>No</span>
            <span className="tabular-nums">{100 - pct}¢</span>
          </button>
        </div>
      ) : settled ? (
        <div className="flex items-center justify-between border-t border-border-low pt-3 font-mono text-xs">
          <span className="text-muted">
            Median {formatMilli(m.resolvedValue)} · {m.reports.length} reports
            {slashed > 0 && <span className="text-alert"> · {slashed} slashed</span>}
          </span>
          <span className={`font-pixel text-xl ${outcome ? "text-signal-soft" : "text-alert"}`}>{outcome ? "YES" : "NO"}</span>
        </div>
      ) : (
        <Link href={`/markets/${address}`} className="border-t border-border-low pt-3 font-mono text-xs text-muted hover:text-foreground">
          See reports →
        </Link>
      )}

      <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
        <span>{formatSol(volume)} SOL vol.</span>
        <span>Close {new Date(Number(m.closeTs) * 1000).toISOString().slice(11, 16)} UTC</span>
      </div>

      <Modal open={tradeSide !== null} onClose={() => setTradeSide(null)} title="Trade">
        <div className="border-b border-border-low px-5 pt-4 pb-3">
          <p className="text-[15px] font-medium leading-snug">{m.question}</p>
        </div>
        {tradeSide !== null && <TradePanel address={address} market={m} initialSide={tradeSide} onDone={onChanged} />}
      </Modal>
    </article>
  );
}
