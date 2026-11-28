"use client";

import { useState } from "react";
import useSWR from "swr";
import { useSolanaClient } from "../lib/solana-client-context";
import { useCluster } from "./cluster-context";
import { STATUS, fetchMarkets, type MarketWithAddress } from "../lib/isobar";
import { MarketCard } from "./market-card";
import { NewMarketButton } from "./create-market-form";
import { Skeleton } from "./ui";

type Tab = "live" | "settled" | "all";

const filters: Record<Tab, (m: MarketWithAddress) => boolean> = {
  live: (m) => m.data.status === STATUS.OPEN,
  settled: (m) => m.data.status !== STATUS.OPEN,
  all: () => true,
};

export function MarketsList({ limit, showToolbar = true, columns = 3 }: { limit?: number; showToolbar?: boolean; columns?: 2 | 3 }) {
  const client = useSolanaClient();
  const { cluster } = useCluster();
  const [tab, setTab] = useState<Tab>(showToolbar ? "live" : "all");
  const { data, error, isLoading, mutate } = useSWR(["markets", cluster] as const, () => fetchMarkets(client), {
    refreshInterval: 5_000,
  });

  const all = data ?? [];
  const counts = { live: all.filter(filters.live).length, settled: all.filter(filters.settled).length, all: all.length };
  // With no live market, show the settled ones rather than an empty page.
  const effective: Tab = tab === "live" && data && counts.live === 0 ? "all" : tab;
  const markets = all.filter(filters[effective]).slice(0, limit);

  return (
    <section className="grid gap-5">
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-low pb-3">
          <div className="flex gap-1">
            {(["live", "settled", "all"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 font-mono text-xs uppercase tracking-[0.12em] ${
                  tab === t ? "bg-foreground text-background" : "text-muted hover:text-foreground"
                }`}
              >
                {t} <span className="opacity-60">{data ? counts[t] : ""}</span>
              </button>
            ))}
          </div>
          <NewMarketButton
            onCreated={() => {
              setTab("live");
              mutate();
            }}
          />
        </div>
      )}

      {error && <p className="font-mono text-sm text-alert">Could not load markets: {String(error.message ?? error)}</p>}
      {tab === "live" && data && counts.live === 0 && showToolbar && (
        <p className="font-mono text-xs text-muted-foreground">No market is live right now. Open one, or browse what the network settled.</p>
      )}

      <div className={`grid content-start gap-4 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : ""}`}>
        {isLoading &&
          Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="grid gap-4 border border-border bg-card p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        {markets.map((m) => (
          <MarketCard key={m.address} address={m.address} market={m.data} onChanged={() => mutate()} />
        ))}
      </div>
    </section>
  );
}
