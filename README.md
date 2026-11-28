# isobar

Prediction markets that settle on the real world. Markets on physical-world questions resolve from a quorum of staked reporters — sensor stations and people — on Solana.

Built for the Dev3pack Solana hackathon. **Live demo:** https://isobar-five.vercel.app (Solana devnet)

Status: Phase 4 (product polish and live deploy).

## Devnet

| | Address |
|---|---|
| isobar program | [`2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy`](https://explorer.solana.com/address/2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy?cluster=devnet) |
| Credit vault | [`FX2jqGrX82MhwGnCevF624MaCYeLMMccv9EcUM9gNrt6`](https://explorer.solana.com/address/FX2jqGrX82MhwGnCevF624MaCYeLMMccv9EcUM9gNrt6?cluster=devnet) |
| Config PDA | [`79yt65PxzTZM2erHQb8g9h3Dowh6xen7Af2nPwAgqkgK`](https://explorer.solana.com/address/79yt65PxzTZM2erHQb8g9h3Dowh6xen7Af2nPwAgqkgK?cluster=devnet) |

- Plan: [docs/TECH_PLAN.md](docs/TECH_PLAN.md)
- Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)
- Brand: [brand/](brand/)

## Development

```bash
npm install
npm run setup   # builds the Anchor program and generates the TypeScript client
npm run dev
```

Copy `.env.example` to `.env.local` and set a devnet RPC (the public endpoint rate-limits program deploys). The web app reads chain data through its own `/api/rpc` proxy, so the RPC key stays on the server.

```bash
npm run test:program                                   # LiteSVM tests
npx tsx --env-file=.env.local scripts/init-config.ts   # one-time devnet config
```

Requires Solana CLI, Anchor 1.1.2 and Node 22. Base template: Solana Foundation `kit/nextjs-anchor` ([notes](docs/template-nextjs-anchor.md)).

## Demo scripts (devnet)

```bash
npx tsx --env-file=.env.local scripts/create-market.ts 9.5 5     # open a London market closing in 5 min
npx tsx --env-file=.env.local scripts/stations.ts                # six stations report and resolve
npx tsx --env-file=.env.local scripts/request.ts "Is X open?"   # open a verification request
npx tsx --env-file=.env.local scripts/humans.ts answer <request> yes,yes,no
npx tsx --env-file=.env.local scripts/humans.ts settle <request>
npx tsx --env-file=.env.local scripts/vault.ts deposit deployer 0.1   # LP capital
npx tsx --env-file=.env.local scripts/vault.ts join station-7 5000     # station joins with a financed stake
npx tsx --env-file=.env.local scripts/vault.ts claim station-7         # claim rewards; 50% repays the loan
npx tsx --env-file=.env.local scripts/agent.ts "Open a London market closing in 10 minutes"   # optional, needs ANTHROPIC_API_KEY
```

The agent (`scripts/agent.ts`) uses Claude (`claude-opus-5-5`) through the Anthropic SDK tool runner. It reads the Open-Meteo forecast, opens a market near the forecast, splits seed liquidity by its own probability and can open verification requests. Spending caps live in code: 0.05 SOL seed per market, 0.02 SOL per bounty, 0.15 SOL per run.
