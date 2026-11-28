import {
  isSolanaError,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
} from "@solana/kit";
import { getIsobarErrorMessage, type IsobarError } from "../generated/isobar";

// Anchor custom errors start at 6000.
const ANCHOR_CUSTOM_ERROR_START = 6000;
const ANCHOR_CUSTOM_ERROR_END = 6100;

export function parseTransactionError(err: unknown): string {
  // Wallet rejection (comes from wallet-standard, not a SolanaError)
  if (err instanceof Error && err.message.includes("User rejected")) {
    return "Transaction was rejected by the wallet.";
  }

  // Anchor custom program errors, anywhere in the cause chain (a preflight failure wraps them),
  // use the Codama-generated messages. Production builds strip kit's own messages, so this matters.
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    if (isSolanaError(e, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM) && typeof e.context?.code === "number") {
      const code = e.context.code;
      if (code >= ANCHOR_CUSTOM_ERROR_START && code < ANCHOR_CUSTOM_ERROR_END) {
        return getIsobarErrorMessage(code as IsobarError);
      }
    }
  }

  // For all other errors, kit's SolanaError already has readable messages.
  // Walk the cause chain to find the deepest message.
  const message = getDeepestMessage(err);
  return message.length > 200 ? `${message.slice(0, 200)}...` : message;
}

function getDeepestMessage(err: unknown): string {
  let deepest = err instanceof Error ? err.message : String(err);
  let current: unknown = err;

  while (current instanceof Error && current.cause) {
    current = current.cause;
    if (current instanceof Error) {
      deepest = current.message;
    }
  }

  return deepest;
}
