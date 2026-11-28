"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClusterSelect } from "./cluster-select";
import { WalletButton } from "./wallet-button";
import { useWallet } from "../lib/wallet/context";
import { useBalance } from "../lib/hooks/use-balance";

/** Connected wallet's devnet balance, with a faucet link when it is too low to trade. */
function Balance() {
  const { wallet } = useWallet();
  const balance = useBalance(wallet?.account.address);
  if (!wallet || balance.lamports == null) return null;
  const sol = Number(balance.lamports) / 1e9;
  return (
    <span className="hidden items-center gap-2 font-mono text-xs text-muted sm:inline-flex">
      <span className="tabular-nums text-foreground">{sol.toFixed(3)}</span> SOL
      {sol < 0.05 && (
        <a href="https://faucet.solana.com" target="_blank" rel="noopener noreferrer" className="text-alert hover:text-foreground">
          Get devnet SOL ↗
        </a>
      )}
    </span>
  );
}

const NAV = [
  { href: "/markets", label: "Markets" },
  { href: "/stations", label: "Stations" },
  { href: "/report", label: "Report" },
  { href: "/vault", label: "Vault" },
  { href: "/network", label: "Network" },
];

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="border-b border-border-low">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-3" aria-label="isobar">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={30} height={30} style={{ imageRendering: "pixelated" }} />
            <span className="font-pixel text-2xl leading-none">isobar</span>
          </Link>
          <nav className="hidden gap-5 font-mono text-xs uppercase tracking-[0.14em] md:flex">
            {NAV.map((n, i) => (
              <Link
                key={n.href}
                href={n.href}
                className={path === n.href ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
              >
                {n.label}
                <sup className="ml-0.5 text-[9px] text-muted-foreground">0{i + 1}</sup>
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <Balance />
          <ClusterSelect />
          <WalletButton />
        </div>
      </div>
      <nav className="flex gap-6 overflow-x-auto border-t border-border-low px-5 py-3 font-mono text-xs uppercase tracking-[0.14em] md:hidden">
            {NAV.map((n, i) => (
              <Link
                key={n.href}
                href={n.href}
                className={path === n.href ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
              >
                {n.label}
                <sup className="ml-0.5 text-[9px] text-muted-foreground">0{i + 1}</sup>
              </Link>
            ))}
      </nav>
    </header>
  );
}
