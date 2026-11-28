// Gasless reporting relayer. A station's device signs (market, value) with its device key; this route
// wraps the signature in an Ed25519 verify instruction plus submit_signed_report and pays the fee.
// The program checks the signature against the device key stored on-chain, so the relayer cannot
// forge or alter a reading: the worst it can do is refuse to relay.
import { address, createKeyPairSignerFromBytes, getBase58Encoder, type KeyPairSigner } from "@solana/kit";
import { createClient } from "@solana/kit-client-rpc";
import { fetchMaybeDevice, findDevicePda, getSubmitSignedReportInstructionAsync } from "../../generated/isobar";
import { ed25519Instruction, hexToBytes, reportMessage } from "../../lib/device-report";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
let relayer: Promise<KeyPairSigner> | null = null;

function getRelayer() {
  const secret = process.env.RELAYER_SECRET_KEY;
  if (!secret) throw new Error("Relayer is not configured (RELAYER_SECRET_KEY)");
  relayer ??= createKeyPairSignerFromBytes(
    secret.trim().startsWith("[") ? new Uint8Array(JSON.parse(secret)) : new Uint8Array(getBase58Encoder().encode(secret.trim()))
  );
  return relayer;
}

type Body = { reporter?: string; market?: string; value?: string; signature?: string };

export async function POST(request: Request) {
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const reporter = address(String(body.reporter));
    const market = address(String(body.market));
    const value = BigInt(String(body.value));
    const signature = hexToBytes(String(body.signature));
    if (signature.length !== 64) throw new Error("signature must be 64 bytes (hex)");

    const signer = await getRelayer();
    const client = createClient({ url: RPC, payer: signer });

    const [devicePda] = await findDevicePda({ reporter });
    const device = await fetchMaybeDevice(client.rpc, devicePda);
    if (!device.exists) return Response.json({ error: "This station has no registered device key" }, { status: 404 });

    const publicKey = new Uint8Array(getBase58Encoder().encode(device.data.device));
    const verify = ed25519Instruction(publicKey, signature, reportMessage(market, value));
    const submit = await getSubmitSignedReportInstructionAsync({ relayer: signer, reporter, market, value });
    const res = await client.sendTransaction([verify, submit]);
    return Response.json({ signature: res.context.signature });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message.slice(0, 300) }, { status: 400 });
  }
}
