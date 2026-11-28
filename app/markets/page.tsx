"use client";

import { SiteHeader } from "../components/site-header";
import { MarketsList } from "../components/markets-list";

export default function Home() {
  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10">
        <div className="grid gap-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            (01) Markets / Devnet
          </span>
          <h1 className="font-pixel-round text-4xl leading-tight md:text-5xl">
            Markets that settle
            <br />
            <span className="text-muted">on the real world.</span>
          </h1>
          <p className="max-w-xl text-muted">
            Trade the temperature in London. Each market resolves from the median of staked sensor stations;
            stations that report far from the median lose part of their stake.
          </p>
        </div>
        <MarketsList />
      </main>
    </div>
  );
}
