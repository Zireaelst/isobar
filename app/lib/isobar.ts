import { getBase58Decoder, getBase64Encoder, type Address } from "@solana/kit";
import {
  ISOBAR_PROGRAM_ADDRESS,
  MARKET_DISCRIMINATOR,
  fetchMaybeUserPosition,
  findUserPositionPda,
  getMarketDecoder,
  type Market,
  type UserPosition,
  REQUEST_DISCRIMINATOR,
  fetchMaybeReporter,
  findReporterPda,
  getRequestDecoder,
  type Reporter,
  type Request,
  REPORTER_DISCRIMINATOR,
  fetchMaybeCreditVault,
  fetchMaybeRewardPool,
  findRewardPoolPda,
  findVaultPda,
  getReporterDecoder,
} from "../generated/isobar";
import type { SolanaClient } from "./solana-client";

export const STATUS = { OPEN: 0, RESOLVED: 1, VOID: 2 } as const;
export const KIND = { NUMERIC: 0, BINARY: 1 } as const;
/** Devnet Config tolerance_milli: what a market created with tolerance 0 settles with. */
export const CONFIG_TOLERANCE_MILLI = 1_500n;
/**
 * Tolerance new markets are opened with. The cell's real stations sit up to ~20 km apart and
 * honestly differ by 2-3 °C, so ±1.5 °C slashed half of them; ±3.0 °C only catches broken ones.
 */
export const MARKET_TOLERANCE_MILLI = 3_000n;

/** Tolerance a market settles (or settled) with. */
export function toleranceOf(m: Pick<Market, "toleranceMilli">) {
  return m.toleranceMilli > 0n ? m.toleranceMilli : CONFIG_TOLERANCE_MILLI;
}

/** True if a numeric reading is outside the market's tolerance around its settled median. */
export function isOffMedian(m: Pick<Market, "toleranceMilli" | "resolvedValue">, value: bigint) {
  const d = value - m.resolvedValue;
  return (d < 0n ? -d : d) > toleranceOf(m);
}
export const LAMPORTS_PER_SOL = 1_000_000_000n;

export type MarketWithAddress = { address: Address; data: Market };

export async function fetchMarkets(client: SolanaClient): Promise<MarketWithAddress[]> {
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        {
          memcmp: {
            offset: 0n,
            bytes: getBase58Decoder().decode(MARKET_DISCRIMINATOR) as never,
            encoding: "base58",
          },
        },
      ],
    })
    .send();
  const decoder = getMarketDecoder();
  const encoder = getBase64Encoder();
  return accounts
    .map((a) => ({ address: a.pubkey, data: decoder.decode(encoder.encode(a.account.data[0])) }))
    .sort((a, b) => Number(b.data.closeTs - a.data.closeTs));
}

export async function fetchPosition(
  client: SolanaClient,
  market: Address,
  user: Address
): Promise<UserPosition | null> {
  const [pda] = await findUserPositionPda({ market, user });
  const acc = await fetchMaybeUserPosition(client.rpc, pda, { commitment: "confirmed" });
  return acc.exists ? acc.data : null;
}

/** Payout a position would receive now (matches claim_winnings on-chain). */
export function payoutFor(m: Market, p: UserPosition): bigint {
  if (p.claimed) return 0n;
  if (m.status === STATUS.VOID) return p.yesAmount + p.noAmount;
  if (m.status !== STATUS.RESOLVED || m.outcome.__option !== "Some") return 0n;
  const yesWon = m.outcome.value;
  const bet = yesWon ? p.yesAmount : p.noAmount;
  const winningPool = yesWon ? m.yesPool : m.noPool;
  if (bet === 0n || winningPool === 0n) return 0n;
  const net = m.yesPool + m.noPool - m.fee;
  return (bet * net) / winningPool;
}

export function formatSol(lamports: bigint, digits = 3): string {
  return (Number(lamports) / Number(LAMPORTS_PER_SOL)).toFixed(digits);
}

export function formatMilli(v: bigint, unit = "°C"): string {
  return `${(Number(v) / 1000).toFixed(1)} ${unit}`;
}

export function yesPercent(m: Market): number {
  const total = m.yesPool + m.noPool;
  if (total === 0n) return 50;
  return Math.round((Number(m.yesPool) / Number(total)) * 100);
}

// ---- Requests and reporters -------------------------------------------------

export const REQUEST_STATUS = { OPEN: 0, FINALIZED: 1, EXPIRED: 2 } as const;
export const REPORTER_KIND = { SENSOR: 0, HUMAN: 1 } as const;
export const CELL_RES = 5;
export const MIN_STAKE = 20_000_000n;

export type RequestWithAddress = { address: Address; data: Request };

export async function fetchRequests(client: SolanaClient): Promise<RequestWithAddress[]> {
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        {
          memcmp: {
            offset: 0n,
            bytes: getBase58Decoder().decode(REQUEST_DISCRIMINATOR) as never,
            encoding: "base58",
          },
        },
      ],
    })
    .send();
  const decoder = getRequestDecoder();
  const encoder = getBase64Encoder();
  return accounts
    .map((a) => ({ address: a.pubkey, data: decoder.decode(encoder.encode(a.account.data[0])) }))
    .sort((a, b) => Number(b.data.deadline - a.data.deadline));
}

export async function fetchReporterFor(
  client: SolanaClient,
  owner: Address
): Promise<{ address: Address; data: Reporter } | null> {
  const [pda] = await findReporterPda({ owner });
  const acc = await fetchMaybeReporter(client.rpc, pda, { commitment: "confirmed" });
  return acc.exists ? { address: pda, data: acc.data } : null;
}

/** SHA-256 over the photo bytes plus location and time; the photo itself never leaves the device. */
export async function evidenceHash(photo: File | null, lat: number, lon: number, ts: number): Promise<Uint8Array> {
  const meta = new TextEncoder().encode(`${lat.toFixed(5)},${lon.toFixed(5)},${ts}`);
  const bytes = photo ? new Uint8Array(await photo.arrayBuffer()) : new Uint8Array();
  const all = new Uint8Array(bytes.length + meta.length);
  all.set(bytes);
  all.set(meta, bytes.length);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- Network ------------------------------------------------------------------


export type ReporterWithAddress = { address: Address; data: Reporter };

export async function fetchReporters(client: SolanaClient): Promise<ReporterWithAddress[]> {
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(REPORTER_DISCRIMINATOR) as never, encoding: "base58" } },
      ],
    })
    .send();
  const decoder = getReporterDecoder();
  return accounts.map((a) => ({ address: a.pubkey, data: decoder.decode(getBase64Encoder().encode(a.account.data[0])) }));
}

export type NetworkStats = {
  stations: number;
  humans: number;
  marketsSettled: number;
  marketsLive: number;
  paidToReporters: bigint;
  vaultDeposits: bigint;
};

export async function fetchNetworkStats(client: SolanaClient): Promise<NetworkStats> {
  const [reporters, markets, [poolPda], [vaultPda]] = await Promise.all([
    fetchReporters(client),
    fetchMarkets(client),
    findRewardPoolPda(),
    findVaultPda(),
  ]);
  const [pool, vault] = await Promise.all([
    fetchMaybeRewardPool(client.rpc, poolPda, { commitment: "confirmed" }),
    fetchMaybeCreditVault(client.rpc, vaultPda, { commitment: "confirmed" }),
  ]);
  return {
    stations: reporters.filter((r) => r.data.kind === REPORTER_KIND.SENSOR).length,
    humans: reporters.filter((r) => r.data.kind === REPORTER_KIND.HUMAN).length,
    marketsSettled: markets.filter((m) => m.data.status !== STATUS.OPEN).length,
    marketsLive: markets.filter((m) => m.data.status === STATUS.OPEN).length,
    paidToReporters: pool.exists ? pool.data.totalOut : 0n,
    vaultDeposits: vault.exists ? vault.data.totalDeposits : 0n,
  };
}
