// Shared helpers for isobar scripts (stations, agent, admin). Devnet only.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  AccountRole,
  address,
  createKeyPairSignerFromBytes,
  getBase58Decoder,
  getBase64Encoder,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type TransactionSigner,
} from "@solana/kit";
import { ISOBAR_PROGRAM_ADDRESS, MARKET_DISCRIMINATOR, getMarketDecoder, type Market } from "../app/generated/isobar";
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

/** System Program transfer (instruction index 2, u64 lamports), built by hand to avoid another dependency. */
export function transferSol(source: TransactionSigner, destination: Address, amount: bigint): Instruction {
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

type Client = ReturnType<typeof clientFor>;

/** Every Market account of the program. */
export async function fetchProgramMarkets(client: Client): Promise<{ address: Address; data: Market }[]> {
  const accounts = await client.rpc
    .getProgramAccounts(ISOBAR_PROGRAM_ADDRESS, {
      encoding: "base64",
      filters: [{ memcmp: { offset: 0n, bytes: getBase58Decoder().decode(MARKET_DISCRIMINATOR) as never, encoding: "base58" } }],
    })
    .send();
  const decoder = getMarketDecoder();
  return accounts.map((a) => ({ address: a.pubkey, data: decoder.decode(getBase64Encoder().encode(a.account.data[0])) }));
}

/** resolve_market takes the reporters of the market as writable remaining accounts, in report order. */
export function withReporters(ix: Instruction, reporters: Address[]): Instruction {
  return { ...ix, accounts: [...(ix.accounts ?? []), ...reporters.map((a) => ({ address: a, role: AccountRole.WRITABLE }))] };
}
