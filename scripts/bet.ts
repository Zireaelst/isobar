// Place a bet from a demo wallet, or claim winnings.
// Run: npx tsx --env-file=.env.local scripts/bet.ts <wallet> <market> yes|no <sol>
//      npx tsx --env-file=.env.local scripts/bet.ts <wallet> <market> claim
import { address } from "@solana/kit";
import { getClaimWinningsInstructionAsync, getPlaceBetInstructionAsync } from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";

async function main() {
  const [wallet, marketArg, side, sol] = process.argv.slice(2);
  if (!wallet || !marketArg || !side) throw new Error("usage: bet.ts <wallet> <market> yes|no|claim [sol]");
  const user = await loadSigner(wallet);
  const market = address(marketArg);
  const client = clientFor(user);

  const ix =
    side === "claim"
      ? await getClaimWinningsInstructionAsync({ user, market })
      : await getPlaceBetInstructionAsync({
          user,
          market,
          amount: BigInt(Math.round(Number(sol) * 1e9)),
          betYes: side === "yes",
        });
  const res = await client.sendTransaction([ix]);
  console.log(`${wallet} ${side} ${sol ?? ""}  ${explorerTx(res.context.signature)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
