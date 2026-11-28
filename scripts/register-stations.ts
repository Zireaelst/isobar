// Register the six demo stations as sensor reporters (idempotent).
// Run: npx tsx --env-file=.env.local scripts/register-stations.ts
import { fetchMaybeReporter, findReporterPda, getRegisterReporterInstructionAsync } from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { STATIONS, cellOf } from "./world";

const STAKE = 20_000_000n; // 0.02 SOL, the config minimum
const SENSOR = 0;

async function main() {
  for (const s of STATIONS.filter((st) => !st.loan)) {
    const owner = await loadSigner(s.key);
    const client = clientFor(owner);
    const [reporter] = await findReporterPda({ owner: owner.address });
    const existing = await fetchMaybeReporter(client.rpc, reporter);
    if (existing.exists) {
      console.log(`${s.key} (${s.area}) already registered: ${reporter}`);
      continue;
    }
    const ix = await getRegisterReporterInstructionAsync({
      owner,
      kind: SENSOR,
      cell: cellOf(s.lat, s.lon),
      stake: STAKE,
    });
    const res = await client.sendTransaction([ix]);
    console.log(`${s.key} (${s.area}) registered: ${reporter}  ${explorerTx(res.context.signature)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
