// Open a numeric temperature market for the demo city.
// Run: npx tsx --env-file=.env.local scripts/create-market.ts [thresholdC] [minutesUntilClose]
// Example: npx tsx --env-file=.env.local scripts/create-market.ts 9.5 5
import { findMarketPda, getCreateMarketInstructionAsync } from "../app/generated/isobar";
import { MARKET_TOLERANCE_MILLI } from "../app/lib/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { CITY, CITY_CELL } from "./world";

const NUMERIC = 0;

async function main() {
  const thresholdC = Number(process.argv[2] ?? 10);
  const minutes = Number(process.argv[3] ?? 5);
  const creator = await loadSigner(process.env.CREATOR ?? "deployer");
  const client = clientFor(creator);

  const closeTs = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
  const hhmm = new Date(Number(closeTs) * 1000).toISOString().slice(11, 16);
  const question = `Will ${CITY.name} read above ${thresholdC.toFixed(1)} °C at ${hhmm} UTC?`;
  const marketId = closeTs; // unique per creator for the demo

  const ix = await getCreateMarketInstructionAsync({
    creator,
    marketId,
    question,
    kind: NUMERIC,
    cell: CITY_CELL,
    threshold: BigInt(Math.round(thresholdC * 1000)),
    cmpGt: true,
    closeTs,
    minReports: 5,
    toleranceMilli: MARKET_TOLERANCE_MILLI,
  });
  const [market] = await findMarketPda({ creator: creator.address, marketId });
  const res = await client.sendTransaction([ix]);
  console.log(`Market ${market}\n  ${question}\n  ${explorerTx(res.context.signature)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
