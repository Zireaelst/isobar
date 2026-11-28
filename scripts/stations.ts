// Station simulator: every tick, each station reports its reading on markets in its cell
// that have closed, then anyone (here: station-1) cranks resolve_market once quorum is in.
// Run: npx tsx --env-file=.env.local scripts/stations.ts [--once]
import { AccountRole, type Address, type Instruction } from "@solana/kit";
import {
  ISOBAR_PROGRAM_ADDRESS,
  MARKET_DISCRIMINATOR,
  fetchConfig,
  findConfigPda,
  findReporterPda,
  getMarketDecoder,
  getResolveMarketInstructionAsync,
  getSubmitReportInstructionAsync,
  type Market,
} from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { STATIONS, cellOf, stationReadingMilli } from "./world";

const TICK_MS = 15_000;
const STATUS_OPEN = 0;
const NUMERIC = 0;

type Client = ReturnType<typeof clientFor>;

async function fetchMarkets(client: Client): Promise<{ address: Address; data: Market }[]> {
  const { getBase58Decoder, getBase64Encoder } = await import("@solana/kit");
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      filters: [{ memcmp: { offset: 0n, bytes: getBase58Decoder().decode(MARKET_DISCRIMINATOR) as never, encoding: "base58" } }],
    })
    .send();
  const decoder = getMarketDecoder();
  return accounts.map((a) => ({
    address: a.pubkey,
    data: decoder.decode(getBase64Encoder().encode(a.account.data[0])),
  }));
}

function withReporters(ix: Instruction, reporters: Address[]): Instruction {
  return {
    ...ix,
    accounts: [...(ix.accounts ?? []), ...reporters.map((address) => ({ address, role: AccountRole.WRITABLE }))],
  };
}

async function tick() {
  const signers = await Promise.all(STATIONS.map((s) => loadSigner(s.key)));
  const cranker = clientFor(signers[0]);
  const [configPda] = await findConfigPda();
  const config = await fetchConfig(cranker.rpc, configPda);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const markets = await fetchMarkets(cranker);

  for (const { address, data: m } of markets) {
    if (m.status !== STATUS_OPEN || m.kind !== NUMERIC || now < m.closeTs) continue;
    const windowEnd = m.closeTs + config.data.reportWindow;
    const reported = new Set(m.reports.map((r) => r.reporter));

    // 1. Reports from stations in this market's cell.
    if (now < windowEnd) {
      for (let i = 0; i < STATIONS.length; i++) {
        const s = STATIONS[i];
        if (cellOf(s.lat, s.lon) !== m.cell) continue;
        const [reporter] = await findReporterPda({ owner: signers[i].address });
        if (reported.has(reporter)) continue;
        const value = await stationReadingMilli(s);
        try {
          const ix = await getSubmitReportInstructionAsync({ owner: signers[i], market: address, value });
          const res = await clientFor(signers[i]).sendTransaction([ix]);
          reported.add(reporter);
          m.reports.push({ reporter, value });
          console.log(`  ${s.key} ${s.area}: ${(Number(value) / 1000).toFixed(2)} °C  ${explorerTx(res.context.signature)}`);
        } catch (e) {
          console.warn(`  ${s.key} report failed:`, (e as Error).message);
        }
      }
    }

    // 2. Resolve once quorum is in (or void after the window).
    if (m.reports.length >= m.minReports || now >= windowEnd) {
      try {
        const ix = await getResolveMarketInstructionAsync({ cranker: signers[0], market: address });
        const res = await cranker.sendTransaction([withReporters(ix, m.reports.map((r) => r.reporter))]);
        console.log(`Resolved ${address}: "${m.question}"  ${explorerTx(res.context.signature)}`);
      } catch (e) {
        console.warn(`Resolve ${address} failed:`, (e as Error).message);
      }
    }
  }
}

async function main() {
  const once = process.argv.includes("--once");
  console.log(`Station simulator: ${STATIONS.length} stations${once ? " (single tick)" : `, tick ${TICK_MS / 1000}s`}`);
  do {
    try {
      await tick();
    } catch (e) {
      console.error("tick failed:", (e as Error).message);
    }
    if (!once) await new Promise((r) => setTimeout(r, TICK_MS));
  } while (!once);
}

main();
