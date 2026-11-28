// One command before recording the demo:
//  1. tops up demo wallets from the deployer (only those below the floor),
//  2. opens a London temperature market closing in N minutes, threshold just under the forecast,
//  3. two traders take opposite sides,
//  4. opens a verification request for the human reporters.
// Then run scripts/stations.ts to settle the market at close.
//
// Run: npx tsx --env-file=.env.local scripts/demo-setup.ts [minutesUntilClose=3]
import { AccountRole, address, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import {
  findMarketPda,
  findRequestPda,
  getCreateMarketInstructionAsync,
  getCreateRequestInstructionAsync,
  getPlaceBetInstructionAsync,
} from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { CITY, CITY_CELL, STATIONS, currentTempC } from "./world";

/** System Program transfer (instruction index 2, u64 lamports), built by hand to avoid another dependency. */
function transferSol(source: TransactionSigner, destination: Address, amount: bigint): Instruction {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, amount, true);
  return {
    programAddress: address("11111111111111111111111111111111"),
    accounts: [
      { address: source.address, role: AccountRole.WRITABLE_SIGNER, signer: source } as never,
      { address: destination, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

const FLOOR = 15_000_000n; // 0.015 SOL
const TOP_UP = 50_000_000n; // 0.05 SOL
const APP = "https://isobar-five.vercel.app";

async function topUp() {
  const deployer = await loadSigner("deployer");
  const client = clientFor(deployer);
  const keys = ["trader-a", "trader-b", "agent", "human-1", "human-2", "human-3", ...STATIONS.map((s) => s.key)];
  for (const key of keys) {
    const s = await loadSigner(key);
    const { value } = await client.rpc.getBalance(s.address).send();
    const big = key.startsWith("trader") || key === "agent";
    if (value >= (big ? FLOOR * 4n : FLOOR)) continue; // traders need room for bets + position rent
    const amount = big ? TOP_UP * 2n : TOP_UP;
    await client.sendTransaction([transferSol(deployer, s.address, amount)]);
    console.log(`  topped up ${key} (+${Number(amount) / 1e9} SOL)`);
  }
}

async function main() {
  const minutes = Number(process.argv[2] ?? 3);
  console.log("1. Wallets");
  await topUp();

  console.log("2. Market");
  const creator = await loadSigner("agent");
  const tempNow = await currentTempC(CITY.lat, CITY.lon);
  const thresholdC = Math.round((tempNow - 0.8) * 10) / 10;
  const closeTs = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
  const hhmm = new Date(Number(closeTs) * 1000).toISOString().slice(11, 16);
  const question = `Will ${CITY.name} read above ${thresholdC.toFixed(1)} °C at ${hhmm} UTC?`;
  const res = await clientFor(creator).sendTransaction([
    await getCreateMarketInstructionAsync({
      creator,
      marketId: closeTs,
      question,
      kind: 0,
      cell: CITY_CELL,
      threshold: BigInt(Math.round(thresholdC * 1000)),
      cmpGt: true,
      closeTs,
      minReports: 5,
    }),
  ]);
  const [market] = await findMarketPda({ creator: creator.address, marketId: closeTs });
  console.log(`  ${question}  (now ${tempNow} °C)\n  ${market}  ${explorerTx(res.context.signature)}`);

  console.log("3. Trades");
  for (const [key, yes, sol] of [
    ["trader-a", true, 0.03],
    ["trader-b", false, 0.02],
  ] as const) {
    const user = await loadSigner(key);
    const r = await clientFor(user).sendTransaction([
      await getPlaceBetInstructionAsync({ user, market, amount: BigInt(Math.round(sol * 1e9)), betYes: yes }),
    ]);
    console.log(`  ${key} ${yes ? "YES" : "NO"} ${sol} SOL  ${explorerTx(r.context.signature)}`);
  }

  console.log("4. Verification request");
  const requestId = BigInt(Date.now());
  const rq = await clientFor(creator).sendTransaction([
    await getCreateRequestInstructionAsync({
      requester: creator,
      requestId,
      question: "Is the Lewisham Shopping Centre open right now?",
      cell: CITY_CELL,
      bounty: 10_000_000n,
      k: 3,
      deadline: BigInt(Math.floor(Date.now() / 1000) + 30 * 60),
    }),
  ]);
  const [request] = await findRequestPda({ requester: creator.address, requestId });
  console.log(`  ${request}  ${explorerTx(rq.context.signature)}`);

  console.log(`\nNext:
  open ${APP}/markets and ${APP}/report
  npx tsx --env-file=.env.local scripts/stations.ts                       # settles the market at ${hhmm} UTC
  npx tsx --env-file=.env.local scripts/humans.ts answer ${request} yes,yes,no
  npx tsx --env-file=.env.local scripts/humans.ts settle ${request}
  npx tsx --env-file=.env.local scripts/vault.ts claim station-7`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
