// JSON-RPC proxy: the browser talks to /api/rpc, and the server forwards to the devnet RPC in
// SOLANA_RPC_URL (e.g. Helius). The RPC key never reaches the client bundle.
// Only the methods the app uses are forwarded, so the endpoint can't be used as an open RPC.

const UPSTREAM = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const MAX_BODY_BYTES = 64 * 1024;

const ALLOWED = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getProgramAccounts",
  "getBalance",
  "getLatestBlockhash",
  "getSignatureStatuses",
  "getEpochInfo",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "getSlot",
  "getBlockHeight",
  "getGenesisHash",
  "getTransaction",
  "simulateTransaction",
  "sendTransaction",
  "isBlockhashValid",
]);

type RpcCall = { method?: unknown };

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Request too large" }, { status: 413 });
  }
  let body: RpcCall | RpcCall[];
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  const blocked = calls.find((c) => typeof c.method !== "string" || !ALLOWED.has(c.method));
  if (blocked) {
    return Response.json({ error: `Method not allowed: ${String(blocked.method)}` }, { status: 403 });
  }

  const upstream = await fetch(UPSTREAM, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: text,
    cache: "no-store",
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}
