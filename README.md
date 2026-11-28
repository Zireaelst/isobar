# isobar

Prediction markets that settle on the real world. Markets on physical-world questions resolve from a quorum of staked reporters — sensor stations and people — on Solana.

Built for the Dev3pack Solana hackathon. Status: Phase 0 (scaffold).

- Plan: [docs/TECH_PLAN.md](docs/TECH_PLAN.md)
- Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)
- Brand: [brand/](brand/)

## Development

```bash
npm install
npm run setup   # builds the Anchor program and generates the TypeScript client
npm run dev
```

Requires Solana CLI, Anchor 1.1.2 and Node 22. Base template: Solana Foundation `kit/nextjs-anchor` ([notes](docs/template-nextjs-anchor.md)).
