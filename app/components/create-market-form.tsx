"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getCreateMarketInstructionAsync } from "../generated/isobar";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useCluster } from "./cluster-context";
import { parseTransactionError } from "../lib/errors";
import { KIND } from "../lib/isobar";

/** The demo city: the H3 res-5 cell the seven London stations cover (see scripts/world.ts). */
const CITY = { name: "London", lat: 51.4584, lon: -0.0482, cell: 0x85194ad3fffffffn };
const DURATIONS = [5, 15, 60];
const label = "font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground";

export function CreateMarketForm({ onCreated }: { onCreated: () => void }) {
  const { signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const [now, setNow] = useState<number | null>(null);
  const [threshold, setThreshold] = useState("");
  const [minutes, setMinutes] = useState(15);

  useEffect(() => {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${CITY.lat}&longitude=${CITY.lon}&current=temperature_2m`;
    fetch(url)
      .then((r) => r.json())
      .then((j: { current?: { temperature_2m?: number } }) => {
        const t = j.current?.temperature_2m;
        if (typeof t === "number") {
          setNow(t);
          setThreshold((prev) => prev || t.toFixed(1));
        }
      })
      .catch(() => undefined);
  }, []);

  async function create() {
    if (!signer) return toast.error("Connect a wallet first");
    const th = Number(threshold);
    if (!Number.isFinite(th)) return toast.error("Enter a threshold in °C");
    const closeTs = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
    const hhmm = new Date(Number(closeTs) * 1000).toISOString().slice(11, 16);
    try {
      const ix = await getCreateMarketInstructionAsync({
        creator: signer,
        marketId: closeTs,
        question: `Will ${CITY.name} read above ${th.toFixed(1)} °C at ${hhmm} UTC?`,
        kind: KIND.NUMERIC,
        cell: CITY.cell,
        threshold: BigInt(Math.round(th * 1000)),
        cmpGt: true,
        closeTs,
        minReports: 5,
      });
      const sig = await send({ instructions: [ix] });
      toast.success("Market opened", {
        description: (
          <a href={getExplorerUrl(`/tx/${sig}`)} target="_blank" rel="noopener noreferrer" className="underline">
            View transaction
          </a>
        ),
      });
      onCreated();
    } catch (e) {
      toast.error(parseTransactionError(e));
    }
  }

  return (
    <section className="grid gap-3 border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className={label}>Open a market / {CITY.name}</span>
        {now !== null && <span className="font-mono text-xs text-muted">Now {now.toFixed(1)} °C · Open-Meteo</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
        <span className="text-muted">Above</span>
        <label className="flex items-center border border-border">
          <input
            id="new-market-threshold"
            type="number"
            step="0.1"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="w-20 bg-transparent px-2 py-2 tabular-nums outline-none"
          />
          <span className="px-2 text-xs text-muted-foreground">°C</span>
        </label>
        <span className="text-muted">in</span>
        <div className="flex border border-border">
          {DURATIONS.map((d) => (
            <button
              key={d}
              onClick={() => setMinutes(d)}
              className={`px-3 py-2 text-xs ${minutes === d ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {d < 60 ? `${d}m` : "1h"}
            </button>
          ))}
        </div>
        <button
          disabled={isSending || status !== "connected"}
          onClick={create}
          className="bg-foreground px-4 py-2 text-xs uppercase tracking-[0.14em] text-background disabled:opacity-40"
        >
          Open market
        </button>
      </div>
      <p className="font-mono text-[11px] text-muted-foreground">
        Settles on the median of the London stations at close. On devnet the stations are simulated: they report while
        scripts/stations.ts is running.
      </p>
    </section>
  );
}
