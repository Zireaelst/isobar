// Open a verification request from the agent wallet without the LLM (for testing and demos).
// Run: npx tsx --env-file=.env.local scripts/request.ts "Is the Lewisham market open right now?" [bountySol] [k] [minutes]
import { findRequestPda, getCreateRequestInstructionAsync } from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { CITY_CELL } from "./world";

async function main() {
  const [question, bounty = "0.01", k = "3", minutes = "30"] = process.argv.slice(2);
  if (!question) throw new Error('usage: request.ts "<yes/no question>" [bountySol] [k] [minutes]');
  const requester = await loadSigner(process.env.REQUESTER ?? "agent");
  const requestId = BigInt(Date.now());
  const ix = await getCreateRequestInstructionAsync({
    requester,
    requestId,
    question,
    cell: CITY_CELL,
    bounty: BigInt(Math.round(Number(bounty) * 1e9)),
    k: Number(k),
    deadline: BigInt(Math.floor(Date.now() / 1000) + Number(minutes) * 60),
  });
  const res = await clientFor(requester).sendTransaction([ix]);
  const [request] = await findRequestPda({ requester: requester.address, requestId });
  console.log(`Request ${request}\n  ${question}\n  ${explorerTx(res.context.signature)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
