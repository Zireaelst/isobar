"use client";

import { useState } from "react";
import Link from "next/link";
import { useNow } from "../lib/hooks/use-now";
import useSWR from "swr";
import { toast } from "sonner";
import type { Address } from "@solana/kit";
import { getClaimWinningsInstructionAsync, getPlaceBetInstructionAsync, type Market } from "../generated/isobar";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useSolanaClient } from "../lib/solana-client-context";
import { useCluster } from "./cluster-context";
import { parseTransactionError } from "../lib/errors";
import {
  KIND,
  LAMPORTS_PER_SOL,
  STATUS,
  TOLERANCE_MILLI,
  fetchPosition,
  formatMilli,
  formatSol,
  payoutFor,
  yesPercent,
} from "../lib/isobar";
import { stationLabel } from "../lib/stations";

function countdown(seconds: number) {
  if (seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, "0")}`;
}

function statusLabel(m: Market, now: number) {
  if (m.status === STATUS.RESOLVED) return { text: "Settled", live: false };
  if (m.status === STATUS.VOID) return { text: "Void · refunds", live: false };
  if (now < Number(m.closeTs)) return { text: `Closes in ${countdown(Number(m.closeTs) - now)}`, live: true };
  return { text: `Reporting ${m.reports.length}/${m.minReports}`, live: true };
}

/** Fee the program takes from a resolved pool (Config.fee_bps on devnet). */
const FEE_BPS = 200;

/** What a new bet would pay out if its side wins, given the current pools (parimutuel, after fee). */
function previewPayout(m: Market, lamports: bigint, yes: boolean): bigint {
  if (lamports <= 0n) return 0n;
  const side = (yes ? m.yesPool : m.noPool) + lamports;
  const total = m.yesPool + m.noPool + lamports;
  const net = total - (total * BigInt(FEE_BPS)) / 10_000n;
  return (lamports * net) / side;
}

export function MarketCard({
  address,
  market: m,
  onChanged,
  compact = false,
}: {
  address: Address;
  market: Market;
  onChanged: () => void;
  /** On the market page: no question link and no quorum list (the page shows both). */
  compact?: boolean;
}) {
  const now = useNow();
  const client = useSolanaClient();
  const { wallet, signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const [amount, setAmount] = useState("0.05");
  const user = wallet?.account.address as Address | undefined;

  const { data: position, mutate: refreshPosition } = useSWR(
    user ? (["position", address, user] as const) : null,
    () => fetchPosition(client, address, user!),
    { refreshInterval: 8_000 }
  );

  const open = m.status === STATUS.OPEN && now < Number(m.closeTs);
  const settled = m.status === STATUS.RESOLVED;
  const outcome = m.outcome.__option === "Some" ? m.outcome.value : null;
  const yes = yesPercent(m);
  const st = statusLabel(m, now);
  const median = m.resolvedValue;
  const payout = position ? payoutFor(m, position) : 0n;
  const lamportsIn = BigInt(Math.max(0, Math.round((Number(amount) || 0) * Number(LAMPORTS_PER_SOL))));

  async function run(label: string, build: () => Promise<Parameters<typeof send>[0]["instructions"][number]>) {
    if (!signer) return toast.error("Connect a wallet first");
    try {
      const ix = await build();
      const sig = await send({ instructions: [ix] });
      toast.success(label, {
        description: (
          <a href={getExplorerUrl(`/tx/${sig}`)} target="_blank" rel="noopener noreferrer" className="underline">
            View transaction
          </a>
        ),
      });
      await refreshPosition();
      onChanged();
    } catch (e) {
      toast.error(parseTransactionError(e));
    }
  }

  const bet = (betYes: boolean) =>
    run(`Bought ${betYes ? "YES" : "NO"}`, () =>
      getPlaceBetInstructionAsync({
        user: signer!,
        market: address,
        amount: BigInt(Math.round(Number(amount) * Number(LAMPORTS_PER_SOL))),
        betYes,
      })
    );
  const claim = () => run("Claimed", () => getClaimWinningsInstructionAsync({ user: signer!, market: address }));

  return (
    <article className="border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-low px-4 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>
          <span className="text-muted">MKT-{String(m.marketId).slice(-4)}</span> / London / {m.kind === KIND.NUMERIC ? "Temp" : "Yes-No"}
        </span>
        <span className={`inline-flex items-center gap-2 ${st.live ? "text-alert" : ""}`}>
          {st.live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-alert" />}
          {st.text}
        </span>
      </header>

      <h3 className="px-4 pt-5 pb-2 text-lg font-medium tracking-tight">
        {compact ? (
          m.question
        ) : (
          <Link href={`/markets/${address}`} className="hover:text-signal-soft">
            {m.question} <span className="font-mono text-xs text-muted-foreground">↗</span>
          </Link>
        )}
      </h3>

      <div className="mx-4 mt-2 flex h-1.5 bg-border-low" aria-hidden="true">
        <div className="bg-signal" style={{ width: `${yes}%` }} />
      </div>

      <div className="mx-4 my-3 grid grid-cols-2 gap-px border border-border-low bg-border-low">
        {[
          { label: "Yes", pct: yes, pool: m.yesPool, won: outcome === true },
          { label: "No", pct: 100 - yes, pool: m.noPool, won: outcome === false },
        ].map((o) => (
          <div key={o.label} className={`grid gap-1 bg-background p-3 ${settled && !o.won ? "opacity-40" : ""}`}>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              {o.label} {settled && o.won && <span className="text-signal-soft">· won</span>}
            </span>
            <span className={`font-pixel text-3xl tabular-nums ${o.label === "Yes" ? "text-signal-soft" : ""}`}>{o.pct}¢</span>
            <span className="font-mono text-xs text-muted-foreground">{formatSol(o.pool)} SOL</span>
          </div>
        ))}
      </div>

      {open && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
          <label className="flex items-center border border-border">
            <input
              id={`amount-${address}`}
              type="number"
              min="0.001"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-20 bg-transparent px-2 py-2 font-mono text-sm tabular-nums outline-none"
            />
            <span className="px-2 font-mono text-xs text-muted-foreground">SOL</span>
          </label>
          <button
            disabled={isSending || status !== "connected"}
            onClick={() => bet(true)}
            className="bg-foreground px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] text-background disabled:opacity-40"
          >
            Buy yes
          </button>
          <button
            disabled={isSending || status !== "connected"}
            onClick={() => bet(false)}
            className="border border-border px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] disabled:opacity-40"
          >
            Buy no
          </button>
          {status !== "connected" && <span className="font-mono text-xs text-muted-foreground">Connect a wallet to trade</span>}
          {lamportsIn > 0n && (
            <p className="w-full font-mono text-[11px] text-muted-foreground">
              Pays about <span className="text-signal-soft">{formatSol(previewPayout(m, lamportsIn, true))} SOL</span> if YES wins ·{" "}
              <span className="text-foreground">{formatSol(previewPayout(m, lamportsIn, false))} SOL</span> if NO wins · 2% fee goes to
              reporters
            </p>
          )}
        </div>
      )}

      {position && (position.yesAmount > 0n || position.noAmount > 0n) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-low px-4 py-3 font-mono text-xs text-muted">
          <span>
            Your position: {formatSol(position.yesAmount)} YES · {formatSol(position.noAmount)} NO
            {position.claimed && " · claimed"}
          </span>
          {payout > 0n && (
            <button
              disabled={isSending}
              onClick={claim}
              className="bg-signal px-3 py-1.5 uppercase tracking-[0.14em] text-background disabled:opacity-40"
            >
              Claim {formatSol(payout)} SOL
            </button>
          )}
        </div>
      )}

      {!compact && m.reports.length > 0 && (
        <div className="grid gap-1.5 border-t border-border-low px-4 py-3 font-mono text-xs text-muted">
          <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            Reporter quorum / k = {m.minReports}
          </span>
          {m.reports.map((r) => {
            const label = stationLabel(r.reporter);
            const off = settled && m.kind === KIND.NUMERIC && (r.value - median > TOLERANCE_MILLI || median - r.value > TOLERANCE_MILLI);
            return (
              <div key={r.reporter} className="grid grid-cols-[72px_1fr_auto] gap-2">
                <span>{label.id}</span>
                <span className="truncate">Sensor / {label.area}</span>
                <span className={off ? "text-alert" : settled ? "text-signal-soft" : ""}>
                  {m.kind === KIND.NUMERIC ? formatMilli(r.value) : r.value === 1n ? "Yes" : "No"}
                  {off && " · slashed"}
                </span>
              </div>
            );
          })}
          {settled && m.kind === KIND.NUMERIC && (
            <div className="grid grid-cols-[72px_1fr_auto] gap-2 text-foreground">
              <span>MEDIAN</span>
              <span>Settled {outcome ? "YES" : "NO"} · threshold {formatMilli(m.threshold)}</span>
              <span className="text-signal-soft">{formatMilli(median)}</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
