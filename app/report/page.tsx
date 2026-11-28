"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { latLngToCell } from "h3-js";
import type { Address, Instruction } from "@solana/kit";
import { AccountRole } from "@solana/kit";
import {
  getAnswerRequestInstructionAsync,
  getClaimRewardsInstructionAsync,
  getFinalizeRequestInstructionAsync,
  getRegisterReporterInstructionAsync,
  type Request,
} from "../generated/isobar";
import { SiteHeader } from "../components/site-header";
import { useCluster } from "../components/cluster-context";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useNow } from "../lib/hooks/use-now";
import { useSolanaClient } from "../lib/solana-client-context";
import { parseTransactionError } from "../lib/errors";
import {
  CELL_RES,
  MIN_STAKE,
  REPORTER_KIND,
  REQUEST_STATUS,
  evidenceHash,
  fetchReporterFor,
  fetchRequests,
  formatSol,
  toHex,
} from "../lib/isobar";

type Fix = { lat: number; lon: number; cell: bigint; ts: number };

function getFix(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser has no location access"));
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          cell: BigInt("0x" + latLngToCell(p.coords.latitude, p.coords.longitude, CELL_RES)),
          ts: Math.floor(Date.now() / 1000),
        }),
      (e) => reject(new Error(e.message || "Location permission denied")),
      { enableHighAccuracy: true, timeout: 15_000 }
    );
  });
}

const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

export default function ReportPage() {
  const client = useSolanaClient();
  const { wallet, signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const owner = wallet?.account.address as Address | undefined;

  const { data: reporter, mutate: refreshReporter } = useSWR(
    owner ? (["reporter", owner] as const) : null,
    () => fetchReporterFor(client, owner!),
    { refreshInterval: 8_000 }
  );
  const { data: requests, mutate: refreshRequests } = useSWR(["requests"] as const, () => fetchRequests(client), {
    refreshInterval: 5_000,
  });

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
      await Promise.all([refreshReporter(), refreshRequests()]);
    } catch (e) {
      toast.error(parseTransactionError(e));
    }
  }

  async function join() {
    try {
      const fix = await getFix();
      await run("Registered as a reporter", () =>
        getRegisterReporterInstructionAsync({ owner: signer!, kind: REPORTER_KIND.HUMAN, cell: fix.cell, stake: MIN_STAKE })
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const open = (requests ?? []).filter((r) => r.data.status === REQUEST_STATUS.OPEN);
  const done = (requests ?? []).filter((r) => r.data.status !== REQUEST_STATUS.OPEN).slice(0, 6);
  const isHuman = reporter?.data.kind === REPORTER_KIND.HUMAN;

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-3xl gap-8 px-5 py-10">
        <div className="grid gap-3">
          <span className={label}>(02) Report / Human reporters</span>
          <h1 className="font-pixel-round text-4xl leading-tight">
            Be the eyes
            <br />
            <span className="text-muted">of the network.</span>
          </h1>
          <p className="max-w-xl text-muted">
            AI agents and markets ask questions about the physical world. Answer the ones in your area with a photo; when
            the majority agrees with you, you earn the bounty. The photo stays on your phone: only its SHA-256 hash and
            your location cell go on-chain.
          </p>
        </div>

        <section className="grid gap-3 border border-border bg-card p-4">
          <span className={label}>Your reporter</span>
          {status !== "connected" && <p className="text-muted">Connect a wallet to start reporting.</p>}
          {status === "connected" && reporter === null && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                disabled={isSending}
                onClick={join}
                className="bg-foreground px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] text-background disabled:opacity-40"
              >
                Join with my location
              </button>
              <span className="font-mono text-xs text-muted-foreground">Stakes {formatSol(MIN_STAKE, 2)} SOL</span>
            </div>
          )}
          {reporter && (
            <div className="grid gap-3">
              <div className="grid grid-cols-3 gap-px border border-border-low bg-border-low">
                {[
                  ["Stake", `${formatSol(reporter.data.stake, 2)}`],
                  ["Accuracy", reporter.data.reports ? `${Math.round((reporter.data.correct / reporter.data.reports) * 100)}%` : "—"],
                  ["Earned", formatSol(reporter.data.rewardsOwed)],
                ].map(([k, v]) => (
                  <div key={k} className="grid gap-1 bg-background p-3">
                    <span className={label}>{k}</span>
                    <span className="font-pixel text-xl tabular-nums">{v}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
                <span>
                  {isHuman ? "Human" : "Sensor"} · cell {reporter.data.cell.toString(16)}
                </span>
                {reporter.data.rewardsOwed > 0n && (
                  <button
                    disabled={isSending}
                    onClick={() => run("Rewards claimed", () => getClaimRewardsInstructionAsync({ owner: signer! }))}
                    className="bg-signal px-3 py-1.5 uppercase tracking-[0.14em] text-background disabled:opacity-40"
                  >
                    Claim {formatSol(reporter.data.rewardsOwed)} SOL
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-3">
          <span className={label}>Open requests ({open.length})</span>
          {open.length === 0 && (
            <p className="border border-dashed border-border px-4 py-8 text-center font-mono text-sm text-muted-foreground">
              No open requests right now.
            </p>
          )}
          {open.map((r) => (
            <RequestCard
              key={r.address}
              address={r.address}
              request={r.data}
              myCell={isHuman ? reporter?.data.cell : undefined}
              myReporter={reporter?.address}
              busy={isSending}
              onAnswer={(yes, photo) =>
                run(`Answered ${yes ? "YES" : "NO"}`, async () => {
                  const fix = await getFix();
                  const proof = await evidenceHash(photo, fix.lat, fix.lon, fix.ts);
                  toast.info(`Evidence hash ${toHex(proof).slice(0, 12)}…`);
                  return getAnswerRequestInstructionAsync({ owner: signer!, request: r.address, yes, proof });
                })
              }
              onFinalize={() =>
                run("Request settled", async () => {
                  const ix = await getFinalizeRequestInstructionAsync({
                    cranker: signer!,
                    request: r.address,
                    requester: r.data.requester,
                  });
                  return {
                    ...ix,
                    accounts: [
                      ...(ix.accounts ?? []),
                      ...r.data.answers.map((a) => ({ address: a.reporter, role: AccountRole.WRITABLE })),
                    ],
                  };
                })
              }
            />
          ))}
        </section>

        {done.length > 0 && (
          <section className="grid gap-2">
            <span className={label}>Recently settled</span>
            {done.map((r) => (
              <div key={r.address} className="grid grid-cols-[1fr_auto] gap-3 border-b border-border-low py-2 text-sm">
                <span className="truncate text-muted">{r.data.question}</span>
                <span className="font-mono text-xs text-signal-soft">
                  {r.data.status === REQUEST_STATUS.EXPIRED
                    ? "Expired · refunded"
                    : `${r.data.outcome.__option === "Some" && r.data.outcome.value ? "YES" : "NO"} · ${r.data.answers.length}/${r.data.k}`}
                </span>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}

function RequestCard({
  address,
  request: r,
  myCell,
  myReporter,
  busy,
  onAnswer,
  onFinalize,
}: {
  address: Address;
  request: Request;
  myCell?: bigint;
  myReporter?: Address;
  busy: boolean;
  onAnswer: (yes: boolean, photo: File | null) => void;
  onFinalize: () => void;
}) {
  const [photo, setPhoto] = useState<File | null>(null);
  const now = useNow(5000);
  const expired = now >= Number(r.deadline);
  const full = r.answers.length >= r.k;
  const inCell = myCell !== undefined && myCell === r.cell;
  const answered = myReporter ? r.answers.some((a) => a.reporter === myReporter) : false;
  const minutes = Math.max(0, Math.round((Number(r.deadline) - now) / 60));

  return (
    <article className="grid gap-3 border border-border bg-card p-4 transition-colors hover:border-muted-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>
          RQ-{String(r.requestId).slice(-4)} / cell {r.cell.toString(16).slice(0, 7)}
        </span>
        <span className="text-alert">{expired ? "Deadline passed" : `${minutes} min left`}</span>
      </div>
      <p className="text-lg font-medium">{r.question}</p>
      <div className="flex flex-wrap gap-4 font-mono text-xs text-muted">
        <span>Bounty {formatSol(r.bounty)} SOL</span>
        <span>
          Answers {r.answers.length}/{r.k}
        </span>
      </div>

      {!expired && !full && inCell && !answered && (
        <div className="grid gap-2">
          <label className="flex cursor-pointer items-center gap-3 border border-dashed border-border px-3 py-2 font-mono text-xs text-muted">
            <input
              id={`photo-${address}`}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
            {photo ? `Photo ready: ${photo.name}` : "Take a photo as evidence (optional)"}
          </label>
          <div className="flex gap-2">
            <button
              disabled={busy}
              onClick={() => onAnswer(true, photo)}
              className="flex-1 bg-signal/15 py-3 font-mono text-xs uppercase tracking-[0.14em] text-signal-soft ring-1 ring-inset ring-signal/40 hover:bg-signal hover:text-background disabled:opacity-40"
            >
              Yes
            </button>
            <button
              disabled={busy}
              onClick={() => onAnswer(false, photo)}
              className="flex-1 bg-alert/10 py-3 font-mono text-xs uppercase tracking-[0.14em] text-alert ring-1 ring-inset ring-alert/30 hover:bg-alert hover:text-background disabled:opacity-40"
            >
              No
            </button>
          </div>
        </div>
      )}
      {!inCell && myCell !== undefined && <p className="font-mono text-xs text-muted-foreground">Outside your cell.</p>}
      {answered && <p className="font-mono text-xs text-signal-soft">You answered. Waiting for the others.</p>}
      {(full || expired) && (
        <button
          disabled={busy}
          onClick={onFinalize}
          className="justify-self-start border border-signal px-3 py-1.5 font-mono text-xs uppercase tracking-[0.14em] text-signal-soft disabled:opacity-40"
        >
          Settle request
        </button>
      )}
    </article>
  );
}
