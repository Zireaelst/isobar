// Device-signed reports: the message format the program checks and the Ed25519 precompile instruction
// that carries the signature. Shared by the browser station, the /api/relay route and the scripts.
import { address, getAddressEncoder, type Address, type Instruction } from "@solana/kit";

export const ED25519_PROGRAM_ADDRESS = address("Ed25519SigVerify111111111111111111111111111");
const TAG = new TextEncoder().encode("isobar-report-v1"); // 16 bytes, matches REPORT_MSG_TAG

/** tag (16) || market (32) || value i64 LE (8) */
export function reportMessage(market: Address, value: bigint): Uint8Array {
  const msg = new Uint8Array(56);
  msg.set(TAG, 0);
  msg.set(getAddressEncoder().encode(market), 16);
  new DataView(msg.buffer).setBigInt64(48, value, true);
  return msg;
}

/** Ed25519 signature-verify instruction with pubkey, signature and message inside its own data. */
export function ed25519Instruction(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Instruction {
  if (publicKey.length !== 32 || signature.length !== 64) throw new Error("bad key or signature length");
  const PK = 16, SIG = 48, MSG = 112;
  const data = new Uint8Array(MSG + message.length);
  const view = new DataView(data.buffer);
  data[0] = 1; // one signature
  [SIG, 0xffff, PK, 0xffff, MSG, message.length, 0xffff].forEach((v, i) => view.setUint16(2 + i * 2, v, true));
  data.set(publicKey, PK);
  data.set(signature, SIG);
  data.set(message, MSG);
  return { programAddress: ED25519_PROGRAM_ADDRESS, accounts: [], data };
}

export function bytesToHex(b: Uint8Array) {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string) {
  if (!/^[0-9a-f]*$/i.test(hex) || hex.length % 2) throw new Error("bad hex");
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
}
