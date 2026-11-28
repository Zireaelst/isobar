// Credit vault: create it, add LP capital, and let a new station join with a financed stake.
//   npx tsx --env-file=.env.local scripts/vault.ts init
//   npx tsx --env-file=.env.local scripts/vault.ts deposit <wallet> <sol>
//   npx tsx --env-file=.env.local scripts/vault.ts join [stationKey] [shareBps]
//   npx tsx --env-file=.env.local scripts/vault.ts status
//   npx tsx --env-file=.env.local scripts/vault.ts claim <reporterWallet>   (claim rewards; repays the loan first)
import {
  fetchCreditVault,
  fetchMaybeCreditVault,
  fetchMaybeLoan,
  findVaultPda,
  findLoanPda,
  findReporterPda,
  getClaimRewardsInstructionAsync,
  getDepositLpInstructionAsync,
  getInitVaultInstructionAsync,
  getRegisterWithLoanInstructionAsync,
} from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { STATIONS, cellOf } from "./world";

const SENSOR = 0;
const sol = (l: bigint) => (Number(l) / 1e9).toFixed(4);

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  const admin = await loadSigner("deployer");
  const adminClient = clientFor(admin);
  const [vault] = await findVaultPda();

  if (cmd === "init") {
    if ((await fetchMaybeCreditVault(adminClient.rpc, vault)).exists) return console.log(`Vault exists: ${vault}`);
    const res = await adminClient.sendTransaction([await getInitVaultInstructionAsync({ admin })]);
    return console.log(`Vault created: ${vault}  ${explorerTx(res.context.signature)}`);
  }
  if (cmd === "deposit") {
    const owner = await loadSigner(a ?? "deployer");
    const amount = BigInt(Math.round(Number(b ?? "0.1") * 1e9));
    const res = await clientFor(owner).sendTransaction([await getDepositLpInstructionAsync({ owner, amount })]);
    return console.log(`${a ?? "deployer"} deposited ${sol(amount)} SOL  ${explorerTx(res.context.signature)}`);
  }
  if (cmd === "join") {
    const st = STATIONS.find((s) => s.key === (a ?? "station-7"));
    if (!st) throw new Error(`unknown station ${a}`);
    const owner = await loadSigner(st.key);
    const ix = await getRegisterWithLoanInstructionAsync({
      owner,
      kind: SENSOR,
      cell: cellOf(st.lat, st.lon),
      shareBps: Number(b ?? 5000),
    });
    const res = await clientFor(owner).sendTransaction([ix]);
    const [reporter] = await findReporterPda({ owner: owner.address });
    return console.log(`${st.key} (${st.area}) joined with a vault-financed stake: ${reporter}  ${explorerTx(res.context.signature)}`);
  }
  if (cmd === "status") {
    const v = await fetchCreditVault(adminClient.rpc, vault);
    console.log(`Vault ${vault}: deposits ${sol(v.data.totalDeposits)} · outstanding ${sol(v.data.outstanding)} · repaid ${sol(v.data.repaid)} · loans ${v.data.loans}`);
    for (const s of STATIONS.filter((x) => x.loan)) {
      const owner = await loadSigner(s.key);
      const [reporter] = await findReporterPda({ owner: owner.address });
      const [loan] = await findLoanPda({ reporter });
      const l = await fetchMaybeLoan(adminClient.rpc, loan);
      if (l.exists) console.log(`  ${s.key} loan: principal ${sol(l.data.principal)} · repaid ${sol(l.data.repaid)} · share ${l.data.shareBps / 100}%`);
    }
    return;
  }
  if (cmd === "claim") {
    const owner = await loadSigner(a);
    const res = await clientFor(owner).sendTransaction([await getClaimRewardsInstructionAsync({ owner })]);
    return console.log(`${a} claimed rewards  ${explorerTx(res.context.signature)}`);
  }
  throw new Error("usage: vault.ts init | deposit <wallet> <sol> | join [station] [shareBps] | status | claim <wallet>");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
