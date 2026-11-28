import { getBase58Decoder, getBase64Encoder, type Address } from "@solana/kit";
import {
  ISOBAR_PROGRAM_ADDRESS,
  MARKET_DISCRIMINATOR,
  fetchMaybeUserPosition,
  findUserPositionPda,
  getMarketDecoder,
  type Market,
  type UserPosition,
} from "../generated/isobar";
import type { SolanaClient } from "./solana-client";

export const STATUS = { OPEN: 0, RESOLVED: 1, VOID: 2 } as const;
export const KIND = { NUMERIC: 0, BINARY: 1 } as const;
/** Matches the devnet Config (tolerance_milli). Used only to label reports in the UI. */
export const TOLERANCE_MILLI = 1_500n;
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
