// Demo human reporters in the London cell. Without a phone in London, these stand in for people.
//   register: npx tsx --env-file=.env.local scripts/humans.ts register
//   answer:   npx tsx --env-file=.env.local scripts/humans.ts answer <request> yes,yes,no
//   settle:   npx tsx --env-file=.env.local scripts/humans.ts settle <request>
import { createHash } from "node:crypto";
import { AccountRole, address, type Instruction } from "@solana/kit";
import {
  fetchMaybeReporter,
  fetchRequest,
  findReporterPda,
  getAnswerRequestInstructionAsync,
  getFinalizeRequestInstructionAsync,
  getRegisterReporterInstructionAsync,
} from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { CITY_CELL } from "./world";

const HUMANS = ["human-1", "human-2", "human-3"];
const HUMAN = 1;
const STAKE = 20_000_000n;

async function register() {
  for (const key of HUMANS) {
    const owner = await loadSigner(key);
    const client = clientFor(owner);
    const [pda] = await findReporterPda({ owner: owner.address });
    if ((await fetchMaybeReporter(client.rpc, pda)).exists) {
      console.log(`${key} already registered: ${pda}`);
      continue;
    }
    const ix = await getRegisterReporterInstructionAsync({ owner, kind: HUMAN, cell: CITY_CELL, stake: STAKE });
    const res = await client.sendTransaction([ix]);
    console.log(`${key} registered: ${pda}  ${explorerTx(res.context.signature)}`);
  }
}

async function answer(requestArg: string, votes: string[]) {
  const request = address(requestArg);
  for (let i = 0; i < votes.length && i < HUMANS.length; i++) {
    const owner = await loadSigner(HUMANS[i]);
    const yes = votes[i] === "yes";
    const proof = new Uint8Array(createHash("sha256").update(`${HUMANS[i]}:${request}:${yes}:${Date.now()}`).digest());
    const ix = await getAnswerRequestInstructionAsync({ owner, request, yes, proof });
    const res = await clientFor(owner).sendTransaction([ix]);
    console.log(`${HUMANS[i]} answered ${yes ? "YES" : "NO"}  ${explorerTx(res.context.signature)}`);
  }
}

async function settle(requestArg: string) {
  const request = address(requestArg);
  const cranker = await loadSigner(HUMANS[0]);
  const client = clientFor(cranker);
  const r = await fetchRequest(client.rpc, request);
  const ix = await getFinalizeRequestInstructionAsync({ cranker, request, requester: r.data.requester });
  const withReporters: Instruction = {
    ...ix,
    accounts: [...(ix.accounts ?? []), ...r.data.answers.map((a) => ({ address: a.reporter, role: AccountRole.WRITABLE }))],
  };
  const res = await client.sendTransaction([withReporters]);
  console.log(`Settled ${request}  ${explorerTx(res.context.signature)}`);
}

async function main() {
  const [cmd, req, votes] = process.argv.slice(2);
  if (cmd === "register") return register();
  if (cmd === "answer") return answer(req, (votes ?? "yes,yes,no").split(","));
  if (cmd === "settle") return settle(req);
  throw new Error("usage: humans.ts register | answer <request> yes,yes,no | settle <request>");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
