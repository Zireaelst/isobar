"use client";

import { SiteHeader } from "../components/site-header";
import { MarketsList } from "../components/markets-list";
import { Label } from "../components/ui";

export default function MarketsPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-2">
            <Label>(01) Markets / Devnet</Label>
            <h1 className="font-pixel-round text-4xl leading-tight">Markets</h1>
            <p className="max-w-lg text-muted">
              Trade the weather in London. Every market settles on the median of seven staked stations; a station far from
              the median loses part of its stake.
            </p>
          </div>
        </div>
        <MarketsList />
      </main>
    </div>
  );
}
