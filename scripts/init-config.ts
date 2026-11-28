// One-time: create the isobar Config and RewardPool on devnet.
// Run: npx tsx --env-file=.env.local scripts/init-config.ts
import { fetchMaybeConfig, findConfigPda, getInitConfigInstructionAsync } from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";

async function main() {
  const admin = await loadSigner("deployer");
  const client = clientFor(admin);
  const [configPda] = await findConfigPda();

  const existing = await fetchMaybeConfig(client.rpc, configPda);
  if (existing.exists) {
    console.log("Config already exists:", configPda, existing.data);
    return;
  }

  const ix = await getInitConfigInstructionAsync({
    admin,
    feeBps: 200, // 2% of each resolved pool to accurate reporters
    slashBps: 1_000, // 10% of an inaccurate reporter's stake
    minStake: 20_000_000n, // 0.02 SOL
    reportWindow: 600n, // 10 minutes after close
    toleranceMilli: 1_500n, // ±1.5 units from the median
  });
  const res = await client.sendTransaction([ix]);
  console.log("Config created:", configPda, explorerTx(res.context.signature));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
