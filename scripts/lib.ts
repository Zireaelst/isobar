// Shared helpers for isobar scripts (stations, agent, admin). Devnet only.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createKeyPairSignerFromBytes, type KeyPairSigner } from "@solana/kit";
import { createClient } from "@solana/kit-client-rpc";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
export const WS_URL = process.env.SOLANA_WS_URL ?? "wss://api.devnet.solana.com";

/** Load a keypair from `.keys/<name>.json`, or the Solana CLI default for "deployer". */
export async function loadSigner(name: string): Promise<KeyPairSigner> {
  const path = name === "deployer" ? join(homedir(), ".config/solana/id.json") : join(process.cwd(), ".keys", `${name}.json`);
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, "utf8"))));
}

export function clientFor(payer: KeyPairSigner) {
  return createClient({ url: RPC_URL, rpcSubscriptionsConfig: { url: WS_URL }, payer });
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
