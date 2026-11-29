"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { HeroBackdrop } from "./components/hero-backdrop";
import { SiteHeader } from "./components/site-header";
import { SettlementFeed } from "./components/settlement-feed";
import { ReadingsTicker } from "./components/readings-ticker";
import { MarketsList } from "./components/markets-list";
import { FeaturedMarket } from "./components/featured-market";
import { Label } from "./components/ui";
import { useSolanaClient } from "./lib/solana-client-context";
import { fetchNetworkStats, formatSol } from "./lib/isobar";
import { ISOBAR_PROGRAM_ADDRESS } from "./generated/isobar";

const STEPS = [
  { title: "Open", body: "Anyone opens a market for a place and a time: London above 9.5 °C at 23:00 UTC." },
  { title: "Trade", body: "Traders buy YES or NO with SOL. Prices move with the pools until the market closes." },
  { title: "Report", body: "Staked stations in that H3 cell submit their reading in a 10-minute window after close." },
  { title: "Settle", body: "The program takes the median. Reports more than 1.5 °C away lose 10% of their stake." },
  { title: "Pay", body: "Winners split the pool. 2% plus the slashed stake goes to the stations that were right." },
];

const LAYERS = [
  {
    title: "Markets",
    body: "Short YES/NO markets on the physical world. Any city with reporters, not only the ones with an official station.",
    href: "/markets",
    cta: "Trade a market",
  },
  {
    title: "Truth",
    body: "Sensor stations settle numbers on the median; people settle yes/no questions on the majority, with a hash of photo evidence on-chain.",
    href: "/report",
    cta: "Become a reporter",
  },
  {
    title: "Capital",
    body: "LPs fund a vault. New stations borrow their stake from it and repay automatically from the fees they earn.",
    href: "/vault",
    cta: "Fund the network",
  },
];

const FAQ = [
  {
    q: "Who decides the outcome?",
    a: "Nobody alone. The market settles on the median of the staked stations in its cell (or the majority of people for yes/no questions). resolve_market can be called by anyone once enough reports are in.",
  },
  {
    q: "What stops a station from lying?",
    a: "Its stake. A report more than the tolerance away from the median loses 10% of the stake, and that SOL goes to the stations that were right. One outlier cannot move the median.",
  },
  {
    q: "What if not enough stations report?",
    a: "After the report window the market voids and every bettor takes their full stake back.",
  },
  {
    q: "Where does a station's income come from?",
    a: "From the markets it settles: 2% of every resolved pool plus the slashed stake of inaccurate stations, plus bounties from verification requests.",
  },
  {
    q: "Is this live?",
    a: "Yes, on Solana devnet, with real stations. Eight WeatherXM and Sensor.Community stations inside the London cell are bridged in: at every close their live readings are signed with their own device keys and settle the market. The original seven simulated stations are still listed, marked as simulated.",
  },
];

export default function Landing() {
  const client = useSolanaClient();
  const { data: stats } = useSWR(["network-stats"] as const, () => fetchNetworkStats(client), { refreshInterval: 15_000 });
  const [temp, setTemp] = useState<number | null>(null);
  useEffect(() => {
    fetch("https://api.open-meteo.com/v1/forecast?latitude=51.4584&longitude=-0.0482&current=temperature_2m")
      .then((r) => r.json())
      .then((j: { current?: { temperature_2m?: number } }) => setTemp(j.current?.temperature_2m ?? null))
      .catch(() => setTemp(null));
  }, []);

  const readouts = [
    { k: "Reporters", v: stats ? String(stats.stations + stats.humans) : "—", unit: "" },
    { k: "Markets settled", v: stats ? String(stats.marketsSettled) : "—", unit: "" },
    { k: "Paid to reporters", v: stats ? formatSol(stats.paidToReporters, 4) : "—", unit: "SOL" },
    { k: "Vault deposits", v: stats ? formatSol(stats.vaultDeposits, 2) : "—", unit: "SOL" },
  ];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <HeroBackdrop temperature={temp} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full bg-gradient-to-b from-background via-background/80 to-transparent md:w-1/2 md:bg-gradient-to-r md:via-background/70"
        />
        <div className="relative mx-auto grid min-h-[640px] max-w-6xl content-start gap-12 px-5 pt-20 pb-64 md:min-h-[720px] md:content-center md:pb-20">
          <div className="grid content-center gap-6">
            <Label>
              {stats ? (
                <>
                  <span className="text-alert">●</span> {stats.marketsLive} live · {stats.stations} stations · Solana devnet
                </>
              ) : (
                "Reading the chain…"
              )}
            </Label>
            <h1 className="max-w-xl font-pixel-round text-5xl leading-[1.02] md:text-7xl">
              Markets that settle
              <br />
              <span className="text-muted">on the real world.</span>
            </h1>
            <p className="max-w-md text-lg text-muted">
              Trade the temperature in London. Every market resolves from a quorum of staked sensors that sign their
              readings, and the ones that lie lose their stake.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/markets" className="inline-flex items-center bg-foreground font-mono text-xs uppercase tracking-[0.14em] text-background">
                <span className="px-5 py-3.5">Trade a market</span>
                <span className="bg-signal px-4 py-3.5">→</span>
              </Link>
              <Link href="/stations" className="border border-border bg-background/60 px-5 py-3.5 font-mono text-xs uppercase tracking-[0.14em] backdrop-blur hover:border-muted">
                Run a station
              </Link>
            </div>
            <div className="hidden max-w-md flex-wrap gap-x-6 gap-y-2 pt-2 font-mono md:flex text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              <span>▪ Median of k stations</span>
              <span>▪ 10% slash outside ±1.5 °C</span>
              <span>▪ 2% of every pool to reporters</span>
            </div>
          </div>
        </div>
      </section>

      <ReadingsTicker />

      {/* Stats */}
      <section className="mx-auto max-w-6xl px-5">
        <div className="grid grid-cols-2 border-x border-b border-border-low md:grid-cols-4">
          {readouts.map((r, i) => (
            <div key={r.k} className={`grid gap-1.5 px-5 py-6 ${i % 2 === 0 ? "border-r" : ""} ${i < 2 ? "border-b md:border-b-0" : ""} border-border-low md:border-r md:last:border-r-0`}>
              <Label>{r.k}</Label>
              <span className="font-pixel text-3xl tabular-nums">
                {r.v} {r.unit && <small className="text-sm text-muted-foreground">{r.unit}</small>}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Live markets */}
      <section className="mx-auto grid max-w-6xl gap-6 px-5 py-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-3">
            <Label>(01) Markets</Label>
            <h2 className="font-pixel-round text-3xl md:text-4xl">Trade what the sensors will read.</h2>
          </div>
          <Link href="/markets" className="font-mono text-xs uppercase tracking-[0.14em] text-signal-soft hover:text-foreground">
            All markets →
          </Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
          <FeaturedMarket />
          <MarketsList limit={2} showToolbar={false} columns={2} />
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-border-low bg-card/40">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20">
          <div className="grid gap-3">
            <Label>(02) How a market settles</Label>
            <h2 className="font-pixel-round text-3xl md:text-4xl">From question to payout in five steps.</h2>
          </div>
          <ol className="grid gap-px border border-border bg-border md:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid content-start gap-3 bg-background p-5">
                <span className="font-pixel text-3xl text-signal-soft">0{i + 1}</span>
                <span className="font-mono text-xs uppercase tracking-[0.14em]">{s.title}</span>
                <p className="text-sm text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <SettlementFeed />

      {/* Three layers */}
      <section className="mx-auto grid max-w-6xl gap-8 border-t border-border-low px-5 py-20">
        <div className="grid gap-3">
          <Label>(04) One network, three layers</Label>
          <h2 className="font-pixel-round text-3xl md:text-4xl">The world is the oracle.</h2>
        </div>
        <div className="grid border border-border md:grid-cols-3">
          {LAYERS.map((l, i) => (
            <Link
              key={l.title}
              href={l.href}
              className={`group grid content-between gap-8 p-6 transition-colors hover:bg-card ${i < 2 ? "border-b border-border md:border-b-0 md:border-r" : ""}`}
            >
              <div className="grid gap-3">
                <span className="font-pixel text-2xl">{l.title}</span>
                <p className="text-muted">{l.body}</p>
              </div>
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-signal-soft group-hover:text-foreground">{l.cta} →</span>
            </Link>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto grid max-w-6xl gap-8 border-t border-border-low px-5 py-20 md:grid-cols-[1fr_1.4fr]">
        <div className="grid content-start gap-3">
          <Label>(05) Questions</Label>
          <h2 className="font-pixel-round text-3xl">Why trust a median?</h2>
          <p className="text-muted">Short answers to what judges and traders ask first.</p>
        </div>
        <div className="grid border-t border-border">
          {FAQ.map((f) => (
            <details key={f.q} className="faq border-b border-border">
              <summary className="flex items-center justify-between gap-4 py-4 text-[15px] hover:text-signal-soft">
                {f.q}
                <span className="faq-plus font-mono text-lg text-muted transition-transform">+</span>
              </summary>
              <p className="pb-5 text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border-low">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-16">
          <h2 className="max-w-lg font-pixel-round text-3xl md:text-4xl">Open a market. Watch the stations settle it.</h2>
          <Link href="/markets" className="inline-flex items-center bg-foreground font-mono text-xs uppercase tracking-[0.14em] text-background">
            <span className="px-5 py-3.5">Go to markets</span>
            <span className="bg-signal px-4 py-3.5">→</span>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border-low">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          <span className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={20} height={20} style={{ imageRendering: "pixelated" }} />
            isobar · Solana devnet · Dev3pack hackathon
          </span>
          <span className="flex gap-6">
            <a href="https://github.com/Zireaelst/isobar" target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              GitHub ↗
            </a>
            <a href={`https://explorer.solana.com/address/${ISOBAR_PROGRAM_ADDRESS}?cluster=devnet`} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              Program {ISOBAR_PROGRAM_ADDRESS.slice(0, 4)}…{ISOBAR_PROGRAM_ADDRESS.slice(-4)} ↗
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
