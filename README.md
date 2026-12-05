# Bilty

**AI agents that broker India's container trucking.**

Bilty is an agent-run freight market for moving shipping containers from Indian ports to factories. A broker agent takes a shipper's load, finds carrier agents through ENS, runs a short auction and locks payment in a USDC escrow on Hedera. The carrier is paid 30% at pickup and 70% when the receiver signs proof of delivery on their phone. The broker keeps a fee and pays its own running costs. Every job event, revenue line and decision is published on Hedera Consensus Service.

The name comes from the _bilty_, the lorry receipt every truckload in India moves on.

> Status: in progress. Built solo during ETHGlobal Agentic Markets (Dec 3 to Dec 6, 2026), From Scratch track. Testnets only: Hedera testnet and Ethereum Sepolia.

## Live links

To be added: dashboard, broker API, HashScan accounts, HCS topics, ENS names.

## How it works

To be added: job lifecycle (posted, bidding, awarded, funded, picked up, delivered, paid).

## Architecture

Planned repo layout (npm workspaces, TypeScript everywhere):

| Path                 | What it is                                                               |
| -------------------- | ------------------------------------------------------------------------ |
| `apps/web`           | Next.js dashboard: load board, live auction, job timeline, P&L, POD page |
| `apps/broker`        | Broker agent service: auction, policy, escrow calls, HCS writes, x402    |
| `apps/carriers`      | Carrier agents (one process, one config per carrier)                     |
| `packages/contracts` | `BiltyEscrow` Solidity contract for Hedera EVM, tests, deploy script     |
| `packages/shared`    | Domain types, money helpers, pure policy engine, auction scoring         |
| `scripts/hedera`     | Account setup, USDC association, HCS topic creation                      |
| `scripts/ens`        | Subnames, agent records, record delegation, carrier suspension           |
| `specs/`             | Build plan, research decisions, design notes                             |

## Economic model

To be added: revenue sources, costs, fee logic, runway, external vs internal revenue.

## How the agent decides

Core rule: the LLM proposes and explains, deterministic rules decide. No model output ever moves money. Details to be added.

## Sponsor integrations

- **Hedera:** to be added, with file references.
- **ENS:** to be added, with file references.

## Setup

Requirements: Node.js 22 or newer, npm 10 or newer.

```bash
npm install
cp .env.example .env   # fill in your own testnet keys; never commit .env
npm run lint           # ESLint plus the no em dash check
npm run format:check   # Prettier
npm test               # unit tests
```

Hedera testnet setup (needs `SHIPPER_ACCOUNT_ID` and `SHIPPER_PRIVATE_KEY` in `.env`; safe to rerun):

```bash
npm run setup:hedera   # creates broker and carrier accounts, associates USDC, creates the 3 HCS topics
```

## Libraries and starters used

No starter kit or template. Every file was written during the hackathon.

| Library                                                           | Used for                               |
| ----------------------------------------------------------------- | -------------------------------------- |
| [TypeScript](https://www.typescriptlang.org/)                     | language                               |
| [ESLint](https://eslint.org/) with `@eslint/js`                   | linting                                |
| [typescript-eslint](https://typescript-eslint.io/)                | TypeScript lint rules                  |
| [globals](https://github.com/sindresorhus/globals)                | Node.js globals for ESLint             |
| [Prettier](https://prettier.io/)                                  | formatting                             |
| [@types/node](https://www.npmjs.com/package/@types/node)          | Node.js type definitions               |
| [Vitest](https://vitest.dev/)                                     | unit tests                             |
| [@hiero-ledger/sdk](https://github.com/hiero-ledger/hiero-sdk-js) | Hedera accounts, tokens and HCS topics |
| [dotenv](https://github.com/motdotla/dotenv)                      | loading `.env` in scripts              |
| [tsx](https://tsx.is/)                                            | running TypeScript scripts             |

## Disclosures

- **Prior work:** before this hackathon I built web3Faregate, which also used x402 on Hedera and ENSv2. No code from it is reused here. Everything in this repo was written after Dec 3, 2026, 10:30pm IST.
- **Pre-existing account:** Hedera testnet account `0.0.10455772` was created before the hackathon. It is used only as the demo shipper and to fund other test accounts, never as the broker. Its payments are tagged as internal revenue in the ledger.
- **Planning docs:** `specs/` holds the build plan, research notes written before hacking started, and the AI usage notes. The planning docs contain no implementation code.

## License

[MIT](LICENSE)
