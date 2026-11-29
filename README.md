<p align="center">
  <img src="brand/logos/isobar-mark.svg" width="96" alt="isobar mark" />
</p>

# isobar

**Prediction markets that settle on the real world.**
Markets on physical-world questions ("Will London read above 15 °C at 14:00?", "Is this café open right now?") resolve from a quorum of staked reporters — sensor stations and people — on Solana. Reporters earn the market fees; new reporters can borrow their stake from a vault and repay it from those fees.

**Live demo:** https://isobar-five.vercel.app (Solana devnet) · Built for the Dev3pack Solana hackathon

---

## Why

- **Weather and other physical-world markets are growing fast, but only where an official data source can settle them.** Today that means a handful of cities with a government station. Everywhere else has no market.
- **Sensor networks (DePIN) collect data that has no buyer.** Station operators earn token emissions, not revenue.
- isobar connects the two: **a market is the buyer of the data that settles it.** A share of every pool pays the reporters who settled it, and that income is what new stations borrow against.

## How it works

Three layers, one Solana program. The central object is the **Reporter**.

| Layer | What happens on-chain |
|---|---|
| **Markets** | Anyone opens a YES/NO market for a cell (H3 hex) and a close time. Traders buy YES or NO with SOL into parimutuel pools. |
| **Truth** | After close, staked reporters in that cell submit readings. Numeric markets settle on the **median**; yes/no questions settle on the **majority** of human reporters. Reports further than the tolerance from the consensus are **slashed**. Not enough reports → the market **voids** and everyone is refunded. |
| **Capital** | LPs deposit SOL into a **credit vault**. A new station or person registers with a stake **financed by the vault**. Every time they claim rewards, a fixed share goes back to the vault **inside `claim_rewards`**, until the loan is repaid. The loan account is a required input, so it cannot be skipped. |

```
  trader ──buy YES/NO──► Market ◄──submit_report── sensor stations (median)
                           │    ◄──answer_request── people with phones (majority)
                  resolve_market (anyone)
                     ├─ winners: claim_winnings
                     ├─ 2% fee + slashed stake ─► RewardPool ─► accurate reporters
                     └─ claim_rewards ─► share_bps ─► CreditVault ◄── LP deposits
                                                       └─ register_with_loan ─► new reporter stake
```

**Real stations, real readings.** The London cell is covered by real weather stations from two open networks: [WeatherXM](https://weatherxm.com), a DePIN weather network that also indexes stations by H3 cell, and [Sensor.Community](https://sensor.community), an open citizen-science network. `scripts/discover-sources.ts` finds every station inside the market cell (today: 4 active WeatherXM stations and 7 outdoor Sensor.Community temperature sensors). `scripts/bridge.ts` gives eight of them an isobar reporter with stake and its own device key, then at every close reads each station's live value from its public API, signs it, and submits it through the relayer. Markets settle on the median of those real readings. The network page shows every station in the cell live, its distance from the median, and whether it would be slashed.

**Stations report gaslessly.** A station's device holds its own Ed25519 key, registered on-chain with `register_device`. It signs `"isobar-report-v1" || market || value`, and any relayer (ours is `/api/relay`) submits that signature with an Ed25519 verify instruction plus `submit_signed_report` and pays the fee. The program reads the instructions sysvar and checks the signature against the stored device key, so a relayer cannot forge or change a reading. A station never needs SOL to report, and the owner's wallet key never has to live on the device.

Agents are first-class users: an AI agent can open markets, seed liquidity and pay humans for one-off checks through `create_request` (bounty in escrow, split among the majority answer).

## Devnet

| | Address |
|---|---|
| isobar program | [`2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy`](https://explorer.solana.com/address/2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy?cluster=devnet) |
| Config PDA | [`79yt65PxzTZM2erHQb8g9h3Dowh6xen7Af2nPwAgqkgK`](https://explorer.solana.com/address/79yt65PxzTZM2erHQb8g9h3Dowh6xen7Af2nPwAgqkgK?cluster=devnet) |
| Credit vault | [`FX2jqGrX82MhwGnCevF624MaCYeLMMccv9EcUM9gNrt6`](https://explorer.solana.com/address/FX2jqGrX82MhwGnCevF624MaCYeLMMccv9EcUM9gNrt6?cluster=devnet) |

Config on devnet: 2% market fee, 10% slash, 0.02 SOL minimum stake, 10-minute report window, ±1.5 °C default tolerance. Each market can set its own tolerance when it is created (0 = the config default); markets opened by the app and scripts use ±3.0 °C, because real stations spread over a ~20 km cell honestly differ by 2–3 °C.

## The program

Anchor 1.1.2, one program, [`anchor/programs/isobar`](anchor/programs/isobar/src/lib.rs).

| Instruction | Who | What |
|---|---|---|
| `init_config`, `init_vault` | admin | Protocol parameters, reward pool, credit vault |
| `register_reporter` | sensor / person | Register for an H3 cell and lock a stake |
| `register_with_loan` | new reporter | Same, with the stake financed by the vault |
| `create_market` / `place_bet` | anyone / traders | Numeric (median vs threshold) or binary market; parimutuel SOL pools |
| `submit_report` | sensor reporter | One reading per reporter, after close, inside the report window, same cell |
| `register_device` | reporter owner | Bind a device Ed25519 key to a reporter |
| `submit_signed_report` | any relayer | Device-signed reading, checked via the Ed25519 precompile; relayer pays the fee |
| `resolve_market` | anyone (crank) | Median or majority, slashing, fee to accurate reporters, or void |
| `claim_winnings` | traders | Pool share minus fee; full refund on a void market |
| `create_request` / `answer_request` / `finalize_request` | agent / people / anyone | Paid one-off verification with a SHA-256 evidence hash; bounty to the majority, or refund after the deadline |
| `deposit_lp` | LPs | Fund the credit vault |
| `claim_rewards` | reporters | Withdraw earnings; repays the stake loan first |

Accounts: `Config`, `RewardPool`, `Reporter`, `Market` (reports stored inline, max 8), `UserPosition`, `Request`, `CreditVault`, `LpPosition`, `Loan`, `Device`.

**Tests:** 10 LiteSVM tests cover device-signed relayed reports (missing, wrong-key, replayed and altered signatures are rejected), median settlement and slashing, wrong reporter order, duplicate reports, void and refunds, human majority, odd-k requests, deadline refunds, wrong cell and low stake, and loan repayment.

```bash
npm run test:program
```

## Built on

| | |
|---|---|
| Program | Anchor 1.1.2, LiteSVM tests |
| Market core | Adapted from the Solana Foundation [Bootcamp 2026 prediction market](https://github.com/solana-foundation/solana-bootcamp-2026/tree/main/11-prediction-market) (MIT) |
| Web app | Solana Foundation [`kit/nextjs-anchor`](https://github.com/solana-foundation/templates/tree/main/kit/nextjs-anchor) template: Next.js 16, `@solana/kit`, wallet-standard |
| Client | [Codama](https://github.com/codama-idl/codama)-generated TypeScript client |
| Cells | [H3](https://h3geo.org) resolution 5 (`h3-js`) |
| Sensor data | [WeatherXM](https://weatherxm.com) public API and [Sensor.Community](https://sensor.community) open data for the bridged stations; [Open-Meteo](https://open-meteo.com) for the original simulated stations |
| RPC | Helius devnet, behind a server-side `/api/rpc` proxy so the key never reaches the browser |
| Agent (optional) | Claude via the Anthropic SDK tool runner |

## Run it

Requirements: Solana CLI, Anchor 1.1.2, Node 22, a devnet RPC URL.

```bash
npm install
cp .env.example .env.local      # set SOLANA_RPC_URL (devnet)
npm run setup                   # build the program (cargo build-sbf) and generate the client
npm run dev                     # http://localhost:3000
```

Demo on devnet (wallets in `.keys/`, never committed):

```bash
npx tsx --env-file=.env.local scripts/demo-setup.ts            # top up demo wallets, open a market + a request
npx tsx --env-file=.env.local scripts/devices.ts               # register a device key per station
npx tsx scripts/discover-sources.ts                            # find the real stations in the cell
npx tsx --env-file=.env.local scripts/bridge.ts register       # give 8 of them a reporter + device key
npx tsx --env-file=.env.local scripts/bridge.ts run            # at every close: live readings, signed, relayed, resolved
npx tsx --env-file=.env.local scripts/humans.ts answer <request> yes,yes,no
npx tsx --env-file=.env.local scripts/humans.ts settle <request>
npx tsx --env-file=.env.local scripts/vault.ts claim station-7 # claim rewards; half repays the loan
```

Other scripts: `stations.ts` (the seven simulated stations), `create-market.ts`, `bet.ts`, `request.ts`, `register-stations.ts`, `vault.ts`, `agent.ts` (needs `ANTHROPIC_API_KEY`). Build notes for macOS toolchain issues are in [docs/TECH_PLAN.md](docs/TECH_PLAN.md#9-makineye-özgü-kurulum-notları-faz-0da-karşılaşıldı).

## Known limits (honest list)

- **The bridge vouches for the stations.** Bridged readings come from real WeatherXM and Sensor.Community hardware, but the stations do not sign: the bridge holds their device keys. Every reading names its source station, so anyone can check it against the public API. WeatherXM's public endpoint is the one its explorer uses and is not documented; its documented Pro API needs a key.
- **The tolerance is a fixed band, not a model of the cell.** ±3.0 °C keeps honest real stations in consensus and still catches broken ones, but it does not account for each station's position or hardware. Markets created before per-market tolerance settle with the config's ±1.5 °C.
- **The first seven stations are simulated** (Open-Meteo plus noise, Catford miscalibrated on purpose). They stay registered for history and are marked as simulated.
- **Reporters can trade the markets they settle.** Median/majority plus slashing makes manipulation expensive, not impossible.
- **No hardware attestation yet.** Device keys prove a reading came from the registered key, not that the key lives in secure hardware. One wallet = one reporter.
- **Credit is simple:** no interest, no default handling, no LP withdrawals yet.
- **Parimutuel pools** (no order book or AMM), SOL only (no USDC yet), max 8 reports per market.
- **Not audited.** Devnet only.

## Repo map

```
anchor/programs/isobar   Solana program + LiteSVM tests
app/                     Next.js app (/, /markets, /stations, /report, /vault, /network, /api/rpc, /api/relay)
app/generated/isobar     Codama client
scripts/                 devnet demo scripts (stations, humans, vault, agent)
brand/                   brand kit, pixel logo, Geist Pixel fonts
docs/                    technical plan, roadmap, demo script
```

## License

MIT — see [LICENSE](LICENSE). Geist Pixel fonts © Vercel, SIL OFL 1.1 ([brand/fonts/OFL.txt](brand/fonts/OFL.txt)).
