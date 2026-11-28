# isobar

Prediction markets that settle on the real world. Markets on physical-world questions resolve from a quorum of staked reporters — sensor stations and people — on Solana.

Built for the Dev3pack Solana hackathon. Status: Phase 1 (program core on devnet).

## Devnet

| | Address |
|---|---|
| isobar program | [`2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy`](https://explorer.solana.com/address/2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy?cluster=devnet) |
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

Copy `.env.example` to `.env.local` and set a devnet RPC (the public endpoint rate-limits program deploys).

```bash
npm run test:program                                   # LiteSVM tests
npx tsx --env-file=.env.local scripts/init-config.ts   # one-time devnet config
```

Requires Solana CLI, Anchor 1.1.2 and Node 22. Base template: Solana Foundation `kit/nextjs-anchor` ([notes](docs/template-nextjs-anchor.md)).
