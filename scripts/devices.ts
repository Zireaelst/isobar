// Give every station a device key and register it on-chain (idempotent).
// Run: npx tsx --env-file=.env.local scripts/devices.ts
import { address, getBase58Decoder } from "@solana/kit";
import { fetchMaybeDevice, findDevicePda, findReporterPda, getRegisterDeviceInstructionAsync } from "../app/generated/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { STATIONS } from "./world";
import { devicePublicKey, loadOrCreateDeviceKey } from "./device";

async function main() {
  for (const s of STATIONS) {
    const owner = await loadSigner(s.key);
    const client = clientFor(owner);
    const [reporter] = await findReporterPda({ owner: owner.address });
    const [devicePda] = await findDevicePda({ reporter });
    const existing = await fetchMaybeDevice(client.rpc, devicePda);
    const pub = getBase58Decoder().decode(devicePublicKey(loadOrCreateDeviceKey(s.key)));
    if (existing.exists) {
      console.log(`${s.key} device already registered: ${existing.data.device}`);
      continue;
    }
    const ix = await getRegisterDeviceInstructionAsync({ owner, deviceArg: address(pub) });
    const res = await client.sendTransaction([ix]);
    console.log(`${s.key} (${s.area}) device ${pub}  ${explorerTx(res.context.signature)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
