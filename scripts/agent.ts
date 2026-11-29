// isobar market agent: Claude reads the London forecast, opens a temperature market whose outcome is
// genuinely uncertain, seeds both sides with liquidity, and can pay humans for a real-world check.
// The agent signs with its own devnet wallet (.keys/agent.json). Spending is capped in code below,
// not in the prompt: tools refuse anything over the caps.
//
// Run: npx tsx --env-file=.env.local scripts/agent.ts "Open a London market closing in 10 minutes"
// Needs ANTHROPIC_API_KEY (or an `ant auth login` profile).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { address } from "@solana/kit";
import {
  findMarketPda,
  findRequestPda,
  getCreateMarketInstructionAsync,
  getCreateRequestInstructionAsync,
  getPlaceBetInstructionAsync,
} from "../app/generated/isobar";
import { MARKET_TOLERANCE_MILLI } from "../app/lib/isobar";
import { clientFor, explorerTx, loadSigner } from "./lib";
import { CITY, CITY_CELL } from "./world";

const LAMPORTS = 1_000_000_000;
/** Hard caps enforced in code. */
const MAX_SEED_PER_MARKET_SOL = 0.05;
const MAX_BOUNTY_SOL = 0.02;
const MAX_TOTAL_SOL_PER_RUN = 0.15;

const NUMERIC = 0;
let spentLamports = 0;

function spend(sol: number) {
  const lamports = Math.round(sol * LAMPORTS);
  if (spentLamports + lamports > MAX_TOTAL_SOL_PER_RUN * LAMPORTS) {
    throw new Error(
      `Refused: this would bring the run's spend to ${((spentLamports + lamports) / LAMPORTS).toFixed(3)} SOL, over the ${MAX_TOTAL_SOL_PER_RUN} SOL cap.`
    );
  }
  spentLamports += lamports;
}

async function main() {
  const task = process.argv.slice(2).join(" ") || `Open one ${CITY.name} temperature market closing in 10 minutes and seed it.`;
  const agent = await loadSigner("agent");
  const solana = clientFor(agent);

  const getForecast = betaZodTool({
    name: "get_forecast",
    description: `Current temperature and the next 3 hourly forecasts (°C, UTC) for the ${CITY.name} market cell, from Open-Meteo.`,
    inputSchema: z.object({}),
    run: async () => {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${CITY.lat}&longitude=${CITY.lon}&current=temperature_2m&hourly=temperature_2m&forecast_hours=3&timezone=UTC`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);
      const j = (await res.json()) as {
        current: { time: string; temperature_2m: number };
        hourly: { time: string[]; temperature_2m: number[] };
      };
      return JSON.stringify({
        now: j.current,
        hourly: j.hourly.time.map((t, i) => ({ time: t, temperature_c: j.hourly.temperature_2m[i] })),
      });
    },
  });

  const createMarket = betaZodTool({
    name: "create_temperature_market",
    description:
      "Open a market: 'Will London read above <threshold_c> °C at close?' It settles on the median of six staked sensor stations at close time. Returns the market address.",
    inputSchema: z.object({
      threshold_c: z.number().min(-30).max(50).describe("Temperature threshold in °C, one decimal"),
      minutes_until_close: z.number().int().min(2).max(120),
    }),
    run: async ({ threshold_c, minutes_until_close }) => {
      const closeTs = BigInt(Math.floor(Date.now() / 1000) + minutes_until_close * 60);
      const hhmm = new Date(Number(closeTs) * 1000).toISOString().slice(11, 16);
      const question = `Will ${CITY.name} read above ${threshold_c.toFixed(1)} °C at ${hhmm} UTC?`;
      const ix = await getCreateMarketInstructionAsync({
        creator: agent,
        marketId: closeTs,
        question,
        kind: NUMERIC,
        cell: CITY_CELL,
        threshold: BigInt(Math.round(threshold_c * 1000)),
        cmpGt: true,
        closeTs,
        minReports: 5,
        toleranceMilli: MARKET_TOLERANCE_MILLI,
      });
      const res = await solana.sendTransaction([ix]);
      const [market] = await findMarketPda({ creator: agent.address, marketId: closeTs });
      console.log(`  market ${market}: ${question}  ${explorerTx(res.context.signature)}`);
      return JSON.stringify({ market, question, close_utc: hhmm });
    },
  });

  const seedLiquidity = betaZodTool({
    name: "seed_liquidity",
    description: `Buy YES and NO on a market from the agent's wallet so traders have both sides. Split by your probability that YES wins. Max ${MAX_SEED_PER_MARKET_SOL} SOL per market.`,
    inputSchema: z.object({
      market: z.string().describe("Market address returned by create_temperature_market"),
      yes_sol: z.number().min(0),
      no_sol: z.number().min(0),
    }),
    run: async ({ market, yes_sol, no_sol }) => {
      if (yes_sol + no_sol > MAX_SEED_PER_MARKET_SOL) {
        throw new Error(`Refused: ${yes_sol + no_sol} SOL is over the ${MAX_SEED_PER_MARKET_SOL} SOL per-market cap.`);
      }
      spend(yes_sol + no_sol);
      const sigs: string[] = [];
      for (const [sol, betYes] of [
        [yes_sol, true],
        [no_sol, false],
      ] as const) {
        if (sol <= 0) continue;
        const ix = await getPlaceBetInstructionAsync({
          user: agent,
          market: address(market),
          amount: BigInt(Math.round(sol * LAMPORTS)),
          betYes,
        });
        const res = await solana.sendTransaction([ix]);
        sigs.push(res.context.signature);
        console.log(`  seeded ${sol} SOL ${betYes ? "YES" : "NO"}  ${explorerTx(res.context.signature)}`);
      }
      return JSON.stringify({ ok: true, transactions: sigs });
    },
  });

  const createRequest = betaZodTool({
    name: "create_verification_request",
    description: `Pay human reporters in the ${CITY.name} cell to check something in the physical world (yes/no). k odd humans answer with photo evidence; the majority shares the bounty. Max bounty ${MAX_BOUNTY_SOL} SOL.`,
    inputSchema: z.object({
      question: z.string().min(8).max(120).describe("A yes/no question a person on the street can check"),
      bounty_sol: z.number().gt(0),
      k: z.union([z.literal(1), z.literal(3), z.literal(5)]),
      minutes: z.number().int().min(5).max(240),
    }),
    run: async ({ question, bounty_sol, k, minutes }) => {
      if (bounty_sol > MAX_BOUNTY_SOL) throw new Error(`Refused: bounty over the ${MAX_BOUNTY_SOL} SOL cap.`);
      spend(bounty_sol);
      const requestId = BigInt(Date.now());
      const ix = await getCreateRequestInstructionAsync({
        requester: agent,
        requestId,
        question,
        cell: CITY_CELL,
        bounty: BigInt(Math.round(bounty_sol * LAMPORTS)),
        k,
        deadline: BigInt(Math.floor(Date.now() / 1000) + minutes * 60),
      });
      const res = await solana.sendTransaction([ix]);
      const [request] = await findRequestPda({ requester: agent.address, requestId });
      console.log(`  request ${request}: ${question}  ${explorerTx(res.context.signature)}`);
      return JSON.stringify({ request, question });
    },
  });

  const claude = new Anthropic();
  const runner = claude.beta.messages.toolRunner({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      `You operate isobar's market agent on Solana devnet. isobar markets settle on the median reading of staked sensor stations in ${CITY.name}.`,
      "Good markets are ones where the outcome is genuinely uncertain: put the threshold close to the forecast for the close time.",
      "When you seed liquidity, split it by your honest probability that YES wins. You only trade from your own wallet; never act for anyone else.",
      "Use only the tools. Tool caps are hard limits; if a tool refuses, adjust and do not retry the same call.",
      "Finish with two or three sentences: what you opened, the threshold you chose and why, and how you split liquidity.",
    ].join("\n"),
    tools: [getForecast, createMarket, seedLiquidity, createRequest],
    messages: [{ role: "user", content: task }],
  });

  const final = await runner;
  if (final.stop_reason === "refusal") {
    console.error("The model declined this task.");
    process.exit(1);
  }
  for (const block of final.content) {
    if (block.type === "text") console.log(`\n${block.text}`);
  }
  console.log(`\nSpent this run: ${(spentLamports / LAMPORTS).toFixed(3)} SOL of ${MAX_TOTAL_SOL_PER_RUN} SOL cap`);
}

main().catch((e) => {
  if (e instanceof Anthropic.AuthenticationError) {
    console.error("Anthropic authentication failed: set ANTHROPIC_API_KEY in .env.local.");
  } else if (e instanceof Anthropic.RateLimitError) {
    console.error("Anthropic rate limit hit; try again shortly.");
  } else {
    console.error(e);
  }
  process.exit(1);
});
