"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { getBase58Decoder, getBase64Encoder, type Address } from "@solana/kit";
import {
  ISOBAR_PROGRAM_ADDRESS,
  LOAN_DISCRIMINATOR,
  fetchMaybeCreditVault,
  fetchMaybeLpPosition,
  findLpPositionPda,
  findVaultPda,
  getDepositLpInstructionAsync,
  getLoanDecoder,
} from "../generated/isobar";
import { SiteHeader } from "../components/site-header";
import { useCluster } from "../components/cluster-context";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useSolanaClient } from "../lib/solana-client-context";
import { parseTransactionError } from "../lib/errors";
import { LAMPORTS_PER_SOL, formatSol } from "../lib/isobar";
import type { SolanaClient } from "../lib/solana-client";

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

async function fetchVault(client: SolanaClient) {
  const [address] = await findVaultPda();
  const v = await fetchMaybeCreditVault(client.rpc, address, { commitment: "confirmed" });
  const { value: lamports } = await client.rpc.getBalance(address, { commitment: "confirmed" }).send();
  return v.exists ? { address, data: v.data, lamports } : null;
}

async function fetchLoans(client: SolanaClient) {
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [{ memcmp: { offset: 0n, bytes: getBase58Decoder().decode(LOAN_DISCRIMINATOR) as never, encoding: "base58" } }],
    })
    .send();
  const decoder = getLoanDecoder();
  return accounts.map((a) => ({ address: a.pubkey, data: decoder.decode(getBase64Encoder().encode(a.account.data[0])) }));
}

export default function VaultPage() {
  const client = useSolanaClient();
  const { wallet, signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const [amount, setAmount] = useState("0.05");
  const owner = wallet?.account.address as Address | undefined;

  const { data: vault, mutate: refreshVault } = useSWR(["vault"] as const, () => fetchVault(client), { refreshInterval: 8_000 });
  const { data: loans } = useSWR(["loans"] as const, () => fetchLoans(client), { refreshInterval: 8_000 });
  const { data: lp, mutate: refreshLp } = useSWR(owner ? (["lp", owner] as const) : null, async () => {
    const [pda] = await findLpPositionPda({ owner: owner! });
    const acc = await fetchMaybeLpPosition(client.rpc, pda, { commitment: "confirmed" });
    return acc.exists ? acc.data : null;
  });

  async function deposit() {
    if (!signer) return toast.error("Connect a wallet first");
    try {
      const ix = await getDepositLpInstructionAsync({
        owner: signer,
        amount: BigInt(Math.round(Number(amount) * Number(LAMPORTS_PER_SOL))),
      });
      const sig = await send({ instructions: [ix] });
      toast.success("Deposited", {
        description: (
          <a href={getExplorerUrl(`/tx/${sig}`)} target="_blank" rel="noopener noreferrer" className="underline">
            View transaction
          </a>
        ),
      });
      await Promise.all([refreshVault(), refreshLp()]);
    } catch (e) {
      toast.error(parseTransactionError(e));
    }
  }

  const v = vault?.data;
  const repaidPct = v && v.outstanding + v.repaid > 0n ? Math.round((Number(v.repaid) / Number(v.outstanding + v.repaid)) * 1000) / 10 : 0;

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-4xl gap-8 px-5 py-10">
        <div className="grid gap-3">
          <span className={label}>(03) Vault / Reporter credit</span>
          <h1 className="font-pixel-round text-4xl leading-tight">
            Fund the network.
            <br />
            <span className="text-muted">Get paid from its readings.</span>
          </h1>
          <p className="max-w-xl text-muted">
            LPs deposit SOL. New stations and people borrow their stake from the vault instead of buying it. A fixed share
            of every reward they claim goes back to the vault, enforced by the program, until the loan is repaid.
          </p>
        </div>

        <section className="grid grid-cols-2 gap-px border border-border bg-border-low md:grid-cols-4">
          {[
            ["In vault", vault ? formatSol(vault.lamports, 4) : "—"],
            ["Deposited", v ? formatSol(v.totalDeposits, 4) : "—"],
            ["Lent out", v ? formatSol(v.outstanding, 4) : "—"],
            ["Repaid", v ? formatSol(v.repaid, 4) : "—"],
          ].map(([k, val]) => (
            <div key={k} className="grid gap-1 bg-card p-4">
              <span className={label}>{k}</span>
              <span className="font-pixel text-2xl tabular-nums">
                {val} <span className="text-sm text-muted-foreground">SOL</span>
              </span>
            </div>
          ))}
        </section>

        <section className="grid gap-2">
          <span className={label}>Repaid / {repaidPct}% of lent principal</span>
          <div className="relative h-1.5 bg-border-low">
            <i className="absolute inset-y-0 left-0 bg-signal" style={{ width: `${repaidPct}%` }} />
          </div>
        </section>

        <section className="grid gap-3 border border-border bg-card p-4">
          <span className={label}>Deposit</span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center border border-border">
              <input
                id="lp-amount"
                type="number"
                min="0.001"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-24 bg-transparent px-2 py-2 font-mono text-sm tabular-nums outline-none"
              />
              <span className="px-2 font-mono text-xs text-muted-foreground">SOL</span>
            </label>
            {[0.05, 0.1, 0.5].map((p) => (
              <button
                key={p}
                onClick={() => setAmount(String(p))}
                className="border border-border px-3 py-2 font-mono text-xs text-muted hover:border-muted hover:text-foreground"
              >
                {p}
              </button>
            ))}
            <button
              disabled={isSending || status !== "connected"}
              onClick={deposit}
              className="bg-foreground px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] text-background disabled:opacity-40"
            >
              Deposit
            </button>
            {lp && <span className="font-mono text-xs text-muted">You have deposited {formatSol(lp.deposited)} SOL</span>}
            {status !== "connected" && <span className="font-mono text-xs text-muted-foreground">Connect a wallet to deposit</span>}
          </div>
          <p className="font-mono text-xs text-muted-foreground">Withdrawals are not in this demo yet.</p>
        </section>

        <section className="grid gap-2">
          <span className={label}>Open loans ({loans?.length ?? 0})</span>
          {(loans ?? []).map((l) => {
            const pct = l.data.principal > 0n ? (Number(l.data.repaid) / Number(l.data.principal)) * 100 : 0;
            return (
              <div key={l.address} className="grid gap-2 border border-border bg-card p-3 font-mono text-xs">
                <div className="flex flex-wrap justify-between gap-2 text-muted">
                  <span>
                    Reporter {String(l.data.reporter).slice(0, 4)}…{String(l.data.reporter).slice(-4)}
                  </span>
                  <span>
                    {formatSol(l.data.repaid, 4)} / {formatSol(l.data.principal, 4)} SOL · {l.data.shareBps / 100}% of rewards
                  </span>
                </div>
                <div className="relative h-1 bg-border-low">
                  <i className="absolute inset-y-0 left-0 bg-signal" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
