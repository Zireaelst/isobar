"use client";

import Link from "next/link";
import useSWR from "swr";
import { IsobarField } from "./components/isobar-field";
import { SiteHeader } from "./components/site-header";
import { SettlementFeed } from "./components/settlement-feed";
import { useSolanaClient } from "./lib/solana-client-context";
import { fetchNetworkStats, formatSol } from "./lib/isobar";
import { ISOBAR_PROGRAM_ADDRESS } from "./generated/isobar";

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

const LAYERS = [
  {
    n: "01",
    title: "Markets",
    body: "Hourly YES/NO markets on the physical world: the temperature in a city at 14:00, whether a shop is open, how long a queue is. Any city, not only the ones with an official station.",
    href: "/markets",
    cta: "Trade a market",
  },
  {
    n: "02",
    title: "Truth",
    body: "Markets settle on a quorum of staked reporters. Sensor stations report readings and settle on the median; people answer with photo evidence and settle on the majority. Reporters far from the consensus lose part of their stake.",
    href: "/report",
    cta: "Become a reporter",
  },
  {
    n: "03",
    title: "Capital",
    body: "New stations borrow their stake from a vault that LPs fund. A share of every reward they claim repays the loan automatically. More markets mean more fees, safer loans and more reporters.",
    href: "/vault",
    cta: "Fund the network",
  },
];

export default function Landing() {
  const client = useSolanaClient();
  const { data: stats } = useSWR(["network-stats"] as const, () => fetchNetworkStats(client), { refreshInterval: 15_000 });

  const readouts = [
    { k: "Reporters online", v: stats ? String(stats.stations + stats.humans) : "—", unit: "" },
    { k: "Markets settled", v: stats ? String(stats.marketsSettled) : "—", unit: "" },
    { k: "Paid to reporters", v: stats ? formatSol(stats.paidToReporters, 4) : "—", unit: "SOL" },
    { k: "Vault deposits", v: stats ? formatSol(stats.vaultDeposits, 2) : "—", unit: "SOL" },
  ];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <section className="relative overflow-hidden border-b border-border-low">
        <IsobarField />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full bg-gradient-to-r from-background via-background/85 to-transparent md:w-3/5"
        />
        <div className="relative mx-auto grid min-h-[560px] max-w-6xl content-between gap-10 px-5 pt-16 md:min-h-[640px]">
          <div className="grid max-w-xl gap-6">
            <span className={label}>
              (01) Live on devnet / {stats ? `${stats.marketsLive} markets open` : "reading the chain"}
            </span>
            <h1 className="font-pixel-round text-5xl leading-[1.02] md:text-7xl">
              Markets that settle
              <br />
              <span className="text-muted">on the real world.</span>
            </h1>
            <p className="max-w-md text-lg text-muted">
              Trade the temperature in London, the queue outside a stadium, whether a café is open. Every market resolves
              from a quorum of sensors and people who staked on telling the truth.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/markets"
                className="inline-flex items-center bg-foreground font-mono text-xs uppercase tracking-[0.14em] text-background"
              >
                <span className="px-4 py-3">Trade a market</span>
                <span className="bg-signal px-3 py-3">→</span>
              </Link>
              <Link
                href="/report"
                className="border border-border px-4 py-3 font-mono text-xs uppercase tracking-[0.14em] hover:border-muted"
              >
                Become a reporter ↗
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 border-t border-border-low bg-background/70 backdrop-blur md:grid-cols-4">
            {readouts.map((r, i) => (
              <div
                key={r.k}
                className={`grid gap-1.5 px-4 py-4 ${i % 2 === 0 ? "border-r" : ""} ${i < 2 ? "border-b md:border-b-0" : ""} border-border-low md:border-r md:last:border-r-0`}
              >
                <span className={label}>{r.k}</span>
                <span className="font-pixel text-2xl tabular-nums">
                  {r.v} {r.unit && <small className="text-sm text-muted-foreground">{r.unit}</small>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SettlementFeed />

      <section className="mx-auto grid max-w-6xl gap-8 border-t border-border-low px-5 py-16">
        <div className="grid gap-3">
          <span className={label}>(03) How it works / Three layers, one network</span>
          <h2 className="font-pixel-round text-3xl md:text-4xl">The world is the oracle.</h2>
        </div>
        <div className="grid border border-border md:grid-cols-3">
          {LAYERS.map((l, i) => (
            <article
              key={l.n}
              className={`grid content-between gap-6 p-6 ${i < 2 ? "border-b border-border md:border-b-0 md:border-r" : ""}`}
            >
              <div className="grid gap-3">
                <span className={label}>
                  {l.n} / {l.title}
                </span>
                <p className="text-muted">{l.body}</p>
              </div>
              <Link href={l.href} className="font-mono text-xs uppercase tracking-[0.14em] text-signal-soft hover:text-foreground">
                {l.cta} →
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 border-t border-border-low px-5 py-16 md:grid-cols-[1fr_1fr]">
        <div className="grid content-start gap-3">
          <span className={label}>(04) Why now</span>
          <h2 className="font-pixel-round text-3xl">DePIN finally gets a buyer.</h2>
        </div>
        <div className="grid gap-4 text-muted">
          <p>
            Weather markets are one of the fastest-growing prediction market categories, but they only exist where an
            official station can settle them. isobar lets any network of sensors settle markets anywhere.
          </p>
          <p>
            Sensor networks collect data that rarely has a buyer. Here every market is one: a share of each pool pays the
            reporters who settled it, and that income is what new stations borrow against.
          </p>
        </div>
      </section>

      <footer className="border-t border-border-low">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
          <span>isobar / Solana devnet / Dev3pack hackathon</span>
          <a
            href={`https://explorer.solana.com/address/${ISOBAR_PROGRAM_ADDRESS}?cluster=devnet`}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            Program {ISOBAR_PROGRAM_ADDRESS.slice(0, 4)}…{ISOBAR_PROGRAM_ADDRESS.slice(-4)} ↗
          </a>
        </div>
      </footer>
    </div>
  );
}
