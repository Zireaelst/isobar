"use client";

import { useState } from "react";
import useSWR from "swr";
import { useSolanaClient } from "../lib/solana-client-context";
import { useCluster } from "./cluster-context";
import { STATUS, fetchMarkets } from "../lib/isobar";
import { MarketCard } from "./market-card";
import { CreateMarketForm } from "./create-market-form";

type Tab = "live" | "settled";

export function MarketsList() {
  const client = useSolanaClient();
  const { cluster } = useCluster();
  const [tab, setTab] = useState<Tab>("live");
  const { data, error, isLoading, mutate } = useSWR(["markets", cluster] as const, () => fetchMarkets(client), {
    refreshInterval: 5_000,
  });

  const markets = (data ?? []).filter((m) => (tab === "live" ? m.data.status === STATUS.OPEN : m.data.status !== STATUS.OPEN));

  return (
    <section className="grid gap-4">
      <CreateMarketForm
        onCreated={() => {
          setTab("live");
          mutate();
        }}
      />
      <div className="flex items-center gap-6 border-b border-border-low font-mono text-xs uppercase tracking-[0.14em]">
        {(["live", "settled"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b py-2 ${tab === t ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {error && <p className="font-mono text-sm text-alert">Could not load markets: {String(error.message ?? error)}</p>}
      {isLoading && <p className="font-mono text-sm text-muted-foreground">Reading markets from devnet…</p>}
      {!isLoading && !error && markets.length === 0 && (
        <p className="border border-dashed border-border px-4 py-8 text-center font-mono text-sm text-muted-foreground">
          {tab === "live" ? "No live markets. Open one above." : "No settled markets yet."}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {markets.map((m) => (
          <MarketCard key={m.address} address={m.address} market={m.data} onChanged={() => mutate()} />
        ))}
      </div>
    </section>
  );
}
