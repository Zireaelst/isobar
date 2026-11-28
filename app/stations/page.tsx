"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { latLngToCell } from "h3-js";
import { address, getBase58Decoder, type Address, type Instruction } from "@solana/kit";
import {
  fetchMaybeDevice,
  findDevicePda,
  getRegisterDeviceInstructionAsync,
  getRegisterReporterInstructionAsync,
  getRegisterWithLoanInstructionAsync,
} from "../generated/isobar";
import { SiteHeader } from "../components/site-header";
import { useCluster } from "../components/cluster-context";
import { Button, Chip, Label, Stat } from "../components/ui";
import { useWallet } from "../lib/wallet/context";
import { useSendTransaction } from "../lib/hooks/use-send-transaction";
import { useSolanaClient } from "../lib/solana-client-context";
import { parseTransactionError } from "../lib/errors";
import { CELL_RES, KIND, MIN_STAKE, REPORTER_KIND, STATUS, fetchMarkets, fetchReporterFor, formatSol } from "../lib/isobar";
import { bytesToHex, reportMessage } from "../lib/device-report";

type Place = { lat: number; lon: number; cell: string };
type LogLine = { t: string; text: string; tone: "ok" | "err" | "info"; sig?: string };

const REPORT_WINDOW = 600;

// ---- browser device key (WebCrypto Ed25519, kept in this browser only) ------------------------

function fromBase64Url(s: string) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function storageKey(owner: string) {
  return `isobar:device:${owner}`;
}

async function loadDevice(owner: string): Promise<{ priv: CryptoKey; pub: Uint8Array; place: Place } | null> {
  try {
    const raw = localStorage.getItem(storageKey(owner));
    if (!raw) return null;
    const { jwk, place } = JSON.parse(raw) as { jwk: JsonWebKey; place: Place };
    const priv = await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, true, ["sign"]);
    const pub = fromBase64Url(jwk.x as string);
    return { priv, pub, place };
  } catch {
    return null;
  }
}

async function createDevice(owner: string, place: Place) {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  try {
    localStorage.setItem(storageKey(owner), JSON.stringify({ jwk, place }));
  } catch {
    // Private mode: the key lives for this tab only.
  }
  return { priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)), place };
}

function getPlace(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser has no location access"));
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          cell: latLngToCell(p.coords.latitude, p.coords.longitude, CELL_RES),
        }),
      (e) => reject(new Error(e.message || "Location permission denied")),
      { timeout: 15_000 }
    );
  });
}

async function readTemperature(place: Place) {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m`);
  const j = (await r.json()) as { current?: { temperature_2m?: number } };
  if (typeof j.current?.temperature_2m !== "number") throw new Error("No reading from Open-Meteo");
  return j.current.temperature_2m;
}

// ---- page -------------------------------------------------------------------------------------

export default function StationsPage() {
  const client = useSolanaClient();
  const { wallet, signer, status } = useWallet();
  const { send, isSending } = useSendTransaction();
  const { getExplorerUrl } = useCluster();
  const owner = wallet?.account.address as Address | undefined;

  const { data: reporter, mutate: refreshReporter } = useSWR(owner ? (["reporter", owner] as const) : null, () => fetchReporterFor(client, owner!), {
    refreshInterval: 10_000,
  });
  const { data: onchainDevice, mutate: refreshDevice } = useSWR(
    reporter ? (["device", reporter.address] as const) : null,
    async () => {
      const [pda] = await findDevicePda({ reporter: reporter!.address });
      const d = await fetchMaybeDevice(client.rpc, pda, { commitment: "confirmed" });
      return d.exists ? d.data : null;
    },
    { refreshInterval: 10_000 }
  );

  const [local, setLocal] = useState<Awaited<ReturnType<typeof loadDevice>>>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const busy = useRef(false);

  useEffect(() => {
    if (owner) loadDevice(owner).then(setLocal);
  }, [owner]);

  const push = useCallback((l: Omit<LogLine, "t">) => {
    setLog((prev) => [{ ...l, t: new Date().toISOString().slice(11, 19) }, ...prev].slice(0, 30));
  }, []);

  async function tx(done: string, build: () => Promise<Instruction>) {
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
      await Promise.all([refreshReporter(), refreshDevice()]);
      return true;
    } catch (e) {
      toast.error(parseTransactionError(e));
      return false;
    }
  }

  async function register(borrow: boolean) {
    try {
      const place = await getPlace();
      const cell = BigInt("0x" + place.cell);
      const ok = await tx(
        borrow ? "Station registered with a vault-financed stake" : "Station registered",
        () =>
          borrow
            ? getRegisterWithLoanInstructionAsync({ owner: signer!, kind: REPORTER_KIND.SENSOR, cell, shareBps: 5000 })
            : getRegisterReporterInstructionAsync({ owner: signer!, kind: REPORTER_KIND.SENSOR, cell, stake: MIN_STAKE })
      );
      if (ok && owner) setLocal(await createDevice(owner, place));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function registerDevice() {
    if (!owner) return;
    let dev = local;
    if (!dev) {
      try {
        dev = await createDevice(owner, await getPlace());
        setLocal(dev);
      } catch (e) {
        return toast.error((e as Error).message);
      }
    }
    const pub = address(getBase58Decoder().decode(dev.pub));
    await tx("Device key registered", () => getRegisterDeviceInstructionAsync({ owner: signer!, deviceArg: pub }));
  }

  // The station loop: report on every closed market in our cell that still needs our reading.
  const tick = useCallback(async () => {
    if (busy.current || !local || !reporter) return;
    busy.current = true;
    try {
      const now = Math.floor(Date.now() / 1000);
      const markets = await fetchMarkets(client);
      const due = markets.filter(
        (m) =>
          m.data.status === STATUS.OPEN &&
          m.data.kind === KIND.NUMERIC &&
          m.data.cell === reporter.data.cell &&
          now >= Number(m.data.closeTs) &&
          now < Number(m.data.closeTs) + REPORT_WINDOW &&
          !m.data.reports.some((r) => r.reporter === reporter.address)
      );
      if (due.length === 0) {
        push({ text: "Idle: no closed market in this cell needs a reading", tone: "info" });
        return;
      }
      for (const m of due) {
        const temp = await readTemperature(local.place);
        const value = BigInt(Math.round(temp * 1000));
        const msg = reportMessage(m.address, value);
        const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", local.priv, msg as BufferSource));
        const res = await fetch("/api/relay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reporter: reporter.address, market: m.address, value: value.toString(), signature: bytesToHex(sig) }),
        });
        const j = (await res.json()) as { signature?: string; error?: string };
        if (res.ok && j.signature) push({ text: `Signed ${temp.toFixed(1)} °C for MKT-${String(m.data.marketId).slice(-4)} · relayed`, tone: "ok", sig: j.signature });
        else push({ text: `Relay refused: ${j.error ?? res.status}`, tone: "err" });
      }
    } catch (e) {
      push({ text: (e as Error).message, tone: "err" });
    } finally {
      busy.current = false;
    }
  }, [client, local, reporter, push]);

  useEffect(() => {
    if (!running) return;
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [running, tick]);

  const isSensor = reporter?.data.kind === REPORTER_KIND.SENSOR;
  const keyMatches = onchainDevice && local && onchainDevice.device === getBase58Decoder().decode(local.pub);
  const step = status !== "connected" ? 1 : !reporter ? 2 : !onchainDevice || !keyMatches ? 3 : 4;

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-5xl gap-10 px-5 py-10">
        <div className="grid gap-3">
          <Label>(05) Stations / Run one</Label>
          <h1 className="font-pixel-round text-4xl leading-tight md:text-5xl">
            Turn this browser
            <br />
            <span className="text-muted">into a weather station.</span>
          </h1>
          <p className="max-w-2xl text-muted">
            A station is a stake, a location cell and a device key. The device signs each reading; any relayer can post it
            and pay the fee, and the program checks the signature against the key you registered. Your wallet never signs
            readings and the device never needs SOL. This browser station uses Open-Meteo at your location as its sensor;
            hardware sends the exact same signed payload.
          </p>
        </div>

        <ol className="grid gap-px border border-border bg-border md:grid-cols-4">
          {["Connect wallet", "Stake for your cell", "Register device key", "Report"].map((t, i) => (
            <li key={t} className={`grid gap-1 bg-background p-4 ${step === i + 1 ? "ring-1 ring-inset ring-signal" : ""}`}>
              <span className={`font-pixel text-2xl ${step > i + 1 ? "text-signal-soft" : step === i + 1 ? "" : "text-muted-foreground"}`}>
                {step > i + 1 ? "✓" : `0${i + 1}`}
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{t}</span>
            </li>
          ))}
        </ol>

        {step === 1 && <p className="border border-dashed border-border p-6 text-center font-mono text-sm text-muted">Connect a wallet (top right) to set up a station.</p>}

        {step === 2 && (
          <section className="grid gap-4 border border-border bg-card p-5">
            <Label>Stake for your H3 cell</Label>
            <p className="text-sm text-muted">
              We read your location once to pick your resolution-5 H3 cell (about 250 km²). Only the cell goes on-chain.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <button onClick={() => register(false)} disabled={isSending} className="grid gap-2 border border-border p-4 text-left hover:border-muted disabled:opacity-40">
                <span className="font-pixel text-xl">Stake {formatSol(MIN_STAKE, 2)} SOL</span>
                <span className="text-sm text-muted">Use your own SOL. You keep all rewards.</span>
              </button>
              <button onClick={() => register(true)} disabled={isSending} className="grid gap-2 border border-signal/50 bg-signal/5 p-4 text-left hover:border-signal disabled:opacity-40">
                <span className="font-pixel text-xl text-signal-soft">Borrow the stake</span>
                <span className="text-sm text-muted">The vault funds your stake. Half of your rewards repay it automatically.</span>
              </button>
            </div>
          </section>
        )}

        {reporter && !isSensor && (
          <p className="font-mono text-xs text-alert">This wallet is registered as a human reporter. Use another wallet for a station.</p>
        )}

        {step === 3 && isSensor && (
          <section className="grid gap-4 border border-border bg-card p-5">
            <Label>Register this browser&apos;s device key</Label>
            <p className="text-sm text-muted">
              {local ? "A device key is ready in this browser." : "We generate an Ed25519 key in this browser."} It never leaves the
              browser; only its public key is stored on-chain.
              {onchainDevice && !keyMatches && " A different key is registered for this station; this browser cannot sign for it."}
            </p>
            {!onchainDevice && (
              <Button onClick={registerDevice} disabled={isSending} className="justify-self-start">
                Register device key
              </Button>
            )}
          </section>
        )}

        {reporter && isSensor && (
          <section className="grid gap-px border border-border bg-border-low md:grid-cols-4">
            <Stat label="Stake" value={formatSol(reporter.data.stake, 3)} unit="SOL" />
            <Stat label="Reports" value={reporter.data.reports} />
            <Stat label="Accuracy" value={reporter.data.reports ? `${Math.round((reporter.data.correct / reporter.data.reports) * 100)}%` : "—"} tone="signal" />
            <Stat label="Earned" value={formatSol(reporter.data.rewardsOwed, 4)} unit="SOL" />
          </section>
        )}

        {step === 4 && (
          <section className="grid gap-4 border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-low px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Label>Station console</Label>
                {running ? <Chip tone="live">Live</Chip> : <Chip>Stopped</Chip>}
                <Chip>cell {reporter!.data.cell.toString(16).slice(0, 7)}</Chip>
                {onchainDevice && <Chip tone="signal">device {String(onchainDevice.device).slice(0, 4)}…{String(onchainDevice.device).slice(-4)} · {onchainDevice.reports} signed</Chip>}
              </div>
              <Button variant={running ? "secondary" : "signal"} onClick={() => setRunning((r) => !r)}>
                {running ? "Stop station" : "Start station"}
              </Button>
            </div>
            <div className="grid max-h-72 gap-1 overflow-y-auto px-5 pb-5 font-mono text-xs">
              {log.length === 0 && <span className="text-muted-foreground">Start the station. It checks every 15 s for closed markets in your cell and reports.</span>}
              {log.map((l, i) => (
                <div key={i} className="grid grid-cols-[64px_1fr_auto] gap-3">
                  <span className="text-muted-foreground">{l.t}</span>
                  <span className={l.tone === "ok" ? "text-signal-soft" : l.tone === "err" ? "text-alert" : "text-muted"}>{l.text}</span>
                  {l.sig && (
                    <a href={getExplorerUrl(`/tx/${l.sig}`)} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-foreground">
                      tx ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
            <p className="border-t border-border-low px-5 py-3 font-mono text-[11px] text-muted-foreground">
              Markets in your cell: open one from Markets (London has a cell of simulated stations; elsewhere your station is the first).
            </p>
          </section>
        )}

        <section className="grid gap-4">
          <Label>Hardware stations</Label>
          <p className="max-w-2xl text-muted">
            An ESP32 with a temperature sensor and an Ed25519 key does the same thing: sign the message below and POST it.
            The program rejects a reading signed by any other key, for any other market, or with a different value.
          </p>
          <pre className="overflow-x-auto border border-border bg-card p-4 font-mono text-xs leading-relaxed text-muted">
{`message = "isobar-report-v1"            // 16 bytes
        || market_pubkey                 // 32 bytes
        || value_milli_celsius (i64 LE)  //  8 bytes

POST /api/relay
{ "reporter":  "<station reporter PDA>",
  "market":    "<market address>",
  "value":     "15300",
  "signature": "<64-byte Ed25519 signature, hex>" }`}
          </pre>
        </section>
      </main>
    </div>
  );
}
