"use client";

import Link from "next/link";
import { ClusterSelect } from "./components/cluster-select";
import { WalletButton } from "./components/wallet-button";
import { MarketsList } from "./components/markets-list";

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border-low">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="flex items-center gap-3" aria-label="isobar">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={30} height={30} style={{ imageRendering: "pixelated" }} />
            <span className="font-pixel text-2xl leading-none">isobar</span>
          </Link>
          <div className="flex items-center gap-3">
            <ClusterSelect />
            <WalletButton />
          </div>
        </div>
      </header>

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
