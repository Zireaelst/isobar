"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import type { Address, Instruction } from "@solana/kit";
import { getClaimWinningsInstructionAsync, getPlaceBetInstructionAsync, type Market } from "../generated/isobar";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useSolanaClient } from "../lib/solana-client-context";
import { useBalance } from "../lib/hooks/use-balance";
import { useNow } from "../lib/hooks/use-now";
import { useCluster } from "./cluster-context";
import { parseTransactionError } from "../lib/errors";
import { LAMPORTS_PER_SOL, STATUS, fetchPosition, formatSol, payoutFor, yesPercent } from "../lib/isobar";
import { Button, Label } from "./ui";

/** Config.fee_bps on devnet: taken from resolved pools and paid to accurate reporters. */
const FEE_BPS = 200n;
const PRESETS = [0.01, 0.05, 0.1];

/** Parimutuel payout of a new bet if its side wins, given current pools, after the fee. */
export function previewPayout(m: Market, lamports: bigint, yes: boolean): bigint {
  if (lamports <= 0n) return 0n;
  const side = (yes ? m.yesPool : m.noPool) + lamports;
  const total = m.yesPool + m.noPool + lamports;
  return (lamports * (total - (total * FEE_BPS) / 10_000n)) / side;
}

export function TradePanel({
  address,
  market: m,
  initialSide = true,
  onDone,
}: {
  address: Address;
  market: Market;
  initialSide?: boolean;
  onDone?: () => void;
}) {
  const now = useNow();
  const client = useSolanaClient();
  const { wallet, signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const user = wallet?.account.address as Address | undefined;
  const balance = useBalance(user);
  const [yes, setYes] = useState(initialSide);
  const [amount, setAmount] = useState("0.05");

  const { data: position, mutate } = useSWR(user ? (["position", address, user] as const) : null, () => fetchPosition(client, address, user!), {
    refreshInterval: 8_000,
  });

  const open = m.status === STATUS.OPEN && now < Number(m.closeTs);
  const pct = yesPercent(m);
  const price = yes ? pct : 100 - pct;
  const lamports = BigInt(Math.max(0, Math.round((Number(amount) || 0) * Number(LAMPORTS_PER_SOL))));
  const toWin = previewPayout(m, lamports, yes);
  const ret = lamports > 0n ? Math.round((Number(toWin) / Number(lamports) - 1) * 100) : 0;
  const claimable = position ? payoutFor(m, position) : 0n;
  const balanceSol = balance.lamports != null ? Number(balance.lamports) / 1e9 : null;

  async function run(done: string, build: () => Promise<Instruction>) {
    if (!signer) return toast.error("Connect a wallet first");
    try {
      const sig = await send({ instructions: [await build()] });
      toast.success(done, {
        description: (
          <a href={getExplorerUrl(`/tx/${sig}`)} target="_blank" rel="noopener noreferrer" className="underline">
            View transaction
          </a>
        ),
      });
      await mutate();
      onDone?.();
    } catch (e) {
      toast.error(parseTransactionError(e));
    }
  }

  return (
    <div className="grid gap-4 p-5">
      {open ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((side) => {
              const active = side === yes;
              const p = side ? pct : 100 - pct;
              return (
                <button
                  key={String(side)}
                  onClick={() => setYes(side)}
                  className={`grid gap-0.5 px-3 py-3 text-left transition-colors ${
                    active
                      ? side
                        ? "bg-signal text-background"
                        : "bg-alert text-background"
                      : "bg-background text-muted ring-1 ring-inset ring-border hover:text-foreground"
                  }`}
                >
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em]">{side ? "Yes" : "No"}</span>
                  <span className="font-pixel text-2xl tabular-nums">{p}¢</span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-2">
            <div className="flex items-baseline justify-between">
              <Label>Amount</Label>
              {balanceSol !== null && <span className="font-mono text-[11px] text-muted-foreground">Balance {balanceSol.toFixed(3)} SOL</span>}
            </div>
            <label className="flex items-center border border-border bg-background focus-within:border-signal">
              <input
                id={`amount-${address}`}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(",", "."))}
                className="w-full bg-transparent px-3 py-3 font-pixel text-2xl tabular-nums outline-none"
              />
              <span className="px-3 font-mono text-xs text-muted-foreground">SOL</span>
            </label>
            <div className="flex gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => setAmount(String(p))}
                  className="flex-1 border border-border py-1.5 font-mono text-[11px] text-muted hover:border-muted hover:text-foreground"
                >
                  {p}
                </button>
              ))}
              {balanceSol !== null && (
                <button
                  onClick={() => setAmount(Math.max(0, balanceSol - 0.01).toFixed(3))}
                  className="flex-1 border border-border py-1.5 font-mono text-[11px] text-muted hover:border-muted hover:text-foreground"
                >
                  Max
                </button>
              )}
            </div>
          </div>

          <dl className="grid gap-1.5 border-t border-border-low pt-3 font-mono text-xs">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Price now</dt>
              <dd>{price}¢</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">To win if {yes ? "YES" : "NO"}</dt>
              <dd className={yes ? "text-signal-soft" : "text-alert"}>
                {formatSol(toWin, 4)} SOL {lamports > 0n && <span className="text-muted-foreground">({ret >= 0 ? "+" : ""}{ret}%)</span>}
              </dd>
            </div>
            <p className="pt-1 text-[11px] text-muted-foreground">Parimutuel: the final payout depends on the pools at close. 2% goes to the reporters who settle it.</p>
          </dl>

          {status === "connected" ? (
            <Button
              variant={yes ? "signal" : "alert"}
              size="lg"
              disabled={isSending || lamports === 0n}
              onClick={() =>
                run(`Bought ${yes ? "YES" : "NO"}`, () => getPlaceBetInstructionAsync({ user: signer!, market: address, amount: lamports, betYes: yes }))
              }
            >
              {isSending ? "Confirm in wallet…" : `Buy ${yes ? "Yes" : "No"} · ${amount || 0} SOL`}
            </Button>
          ) : (
            <p className="border border-dashed border-border px-3 py-3 text-center font-mono text-xs text-muted">Connect a wallet (top right) to trade</p>
          )}
        </>
      ) : (
        <div className="grid gap-2">
          <Label>{m.status === STATUS.OPEN ? "Trading closed · waiting for reporters" : m.status === STATUS.VOID ? "Market voided · bets refunded" : "Market settled"}</Label>
          {m.status === STATUS.RESOLVED && m.outcome.__option === "Some" && (
            <p className={`font-pixel text-4xl ${m.outcome.value ? "text-signal-soft" : "text-alert"}`}>{m.outcome.value ? "YES" : "NO"}</p>
          )}
        </div>
      )}

      {position && (position.yesAmount > 0n || position.noAmount > 0n) && (
        <div className="grid gap-3 border-t border-border-low pt-3">
          <div className="flex justify-between font-mono text-xs">
            <span className="text-muted-foreground">Your position</span>
            <span>
              <span className="text-signal-soft">{formatSol(position.yesAmount)} YES</span> ·{" "}
              <span className="text-alert">{formatSol(position.noAmount)} NO</span>
              {position.claimed && <span className="text-muted-foreground"> · claimed</span>}
            </span>
          </div>
          {claimable > 0n && (
            <Button
              variant="signal"
              disabled={isSending}
              onClick={() => run("Winnings claimed", () => getClaimWinningsInstructionAsync({ user: signer!, market: address }))}
            >
              Claim {formatSol(claimable, 4)} SOL
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
