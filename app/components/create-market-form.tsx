"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getCreateMarketInstructionAsync } from "../generated/isobar";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useCluster } from "./cluster-context";
import { parseTransactionError } from "../lib/errors";
import { KIND, MARKET_TOLERANCE_MILLI } from "../lib/isobar";
import { useNow } from "../lib/hooks/use-now";
import { Button, Chip, Label, Modal } from "./ui";

/** Cities the network covers. Only London has stations on devnet; the rest show where it grows next. */
const CITIES = [
  { name: "London", lat: 51.4584, lon: -0.0482, cell: 0x85194ad3fffffffn, stations: 7, live: true },
  { name: "Istanbul", lat: 41.0082, lon: 28.9784, cell: 0n, stations: 0, live: false },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503, cell: 0n, stations: 0, live: false },
];
const DURATIONS = [
  { min: 5, label: "5 min" },
  { min: 15, label: "15 min" },
  { min: 60, label: "1 hour" },
];

function useCurrentTemp(lat: number, lon: number) {
  const [t, setT] = useState<number | null>(null);
  useEffect(() => {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m`)
      .then((r) => r.json())
      .then((j: { current?: { temperature_2m?: number } }) => setT(j.current?.temperature_2m ?? null))
      .catch(() => setT(null));
  }, [lat, lon]);
  return t;
}

export function NewMarketButton({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>+ New market</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="New market">
        <CreateMarketForm
          onCreated={() => {
            setOpen(false);
            onCreated();
          }}
        />
      </Modal>
    </>
  );
}

function CreateMarketForm({ onCreated }: { onCreated: () => void }) {
  const { signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const city = CITIES[0];
  const now = useCurrentTemp(city.lat, city.lon);
  const [above, setAbove] = useState(true);
  const [offset, setOffset] = useState(0);
  const [minutes, setMinutes] = useState(15);

  const base = now ?? 10;
  const threshold = Math.round((base + offset) * 10) / 10;
  const nowSec = useNow(15_000);
  const closeAt = new Date((nowSec + minutes * 60) * 1000);
  const hhmm = closeAt.toISOString().slice(11, 16);
  const question = `Will ${city.name} read ${above ? "above" : "below"} ${threshold.toFixed(1)} °C at ${hhmm} UTC?`;

  async function create() {
    if (!signer) return toast.error("Connect a wallet first");
    const closeTs = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
    try {
      const ix = await getCreateMarketInstructionAsync({
        creator: signer,
        marketId: closeTs,
        question,
        kind: KIND.NUMERIC,
        cell: city.cell,
        threshold: BigInt(Math.round(threshold * 1000)),
        cmpGt: above,
        closeTs,
        minReports: 5,
        toleranceMilli: MARKET_TOLERANCE_MILLI,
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
    <div className="grid gap-5 p-5">
      <div className="grid gap-2">
        <Label>City</Label>
        <div className="grid grid-cols-3 gap-2">
          {CITIES.map((c) => (
            <button
              key={c.name}
              disabled={!c.live}
              className={`grid gap-0.5 px-3 py-2 text-left ${c.live ? "bg-foreground text-background" : "cursor-not-allowed border border-border text-muted-foreground"}`}
            >
              <span className="text-sm">{c.name}</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em]">{c.live ? `${c.stations} stations` : "Soon"}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <Label>Temperature</Label>
          <span className="font-mono text-[11px] text-muted-foreground">{now === null ? "Loading Open-Meteo…" : `Now ${now.toFixed(1)} °C`}</span>
        </div>
        <div className="flex border border-border">
          {[true, false].map((a) => (
            <button
              key={String(a)}
              onClick={() => setAbove(a)}
              className={`flex-1 py-2 font-mono text-xs uppercase tracking-[0.12em] ${above === a ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {a ? "Above" : "Below"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setOffset((o) => Math.round((o - 0.5) * 10) / 10)} className="border border-border px-3 py-2 font-mono text-sm hover:border-muted" aria-label="Lower threshold">
            −
          </button>
          <div className="grid flex-1 justify-items-center">
            <span className="font-pixel text-4xl tabular-nums">{threshold.toFixed(1)}°</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {offset === 0 ? "at current reading" : `${offset > 0 ? "+" : ""}${offset.toFixed(1)} vs now`}
            </span>
          </div>
          <button onClick={() => setOffset((o) => Math.round((o + 0.5) * 10) / 10)} className="border border-border px-3 py-2 font-mono text-sm hover:border-muted" aria-label="Raise threshold">
            +
          </button>
        </div>
        <input
          id="threshold-slider"
          type="range"
          min={-5}
          max={5}
          step={0.1}
          value={offset}
          onChange={(e) => setOffset(Number(e.target.value))}
          className="w-full accent-[var(--signal)]"
          aria-label="Threshold relative to current temperature"
        />
      </div>

      <div className="grid gap-2">
        <Label>Closes in</Label>
        <div className="grid grid-cols-3 gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d.min}
              onClick={() => setMinutes(d.min)}
              className={`py-2 font-mono text-xs ${minutes === d.min ? "bg-foreground text-background" : "border border-border text-muted hover:text-foreground"}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2 border border-border-low bg-background p-4">
        <div className="flex gap-2">
          <Chip>Preview</Chip>
          <Chip>Settles on median of {city.stations} stations</Chip>
        </div>
        <p className="text-[15px] font-medium leading-snug">{question}</p>
        <p className="font-mono text-[11px] text-muted-foreground">
          Reports open at {hhmm} UTC for 10 minutes. Stations more than 1.5 °C from the median lose 10% of their stake.
        </p>
      </div>

      {status === "connected" ? (
        <Button size="lg" disabled={isSending || now === null} onClick={create}>
          {isSending ? "Confirm in wallet…" : "Open market"}
        </Button>
      ) : (
        <p className="border border-dashed border-border px-3 py-3 text-center font-mono text-xs text-muted">Connect a wallet (top right) to open a market</p>
      )}
      <p className="font-mono text-[10px] leading-relaxed text-muted-foreground">
        Devnet demo: the London stations are simulated and report while scripts/stations.ts is running.
      </p>
    </div>
  );
}
