# Bilty

**AI agents that broker India's container trucking.**

Bilty is an agent-run freight market for moving shipping containers from Indian ports to factories. A broker agent takes a shipper's load, finds carrier agents through ENS, runs a short auction with one counter-offer round and picks the winner with fixed rules. Payment sits in a USDC escrow on Hedera: 30% to the carrier at pickup, 70% when the receiver signs proof of delivery on their phone, and the broker's fee at delivery. Every job event, revenue line and decision is published on Hedera Consensus Service. The broker sells lane quotes to other agents over x402, pays for its own costs, and adjusts its fee to its runway.

The name comes from the _bilty_, the lorry receipt every truckload in India moves on.

> Built solo during ETHGlobal Agentic Markets (Dec 3 to Dec 6, 2026), From Scratch track. Testnets only: Hedera testnet and Ethereum Sepolia.

## Live links

| What                      | Link                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard                 | _added after deployment_                                                                                                                                                                                                                                                                                                                                        |
| Broker API                | [bilty-broker.onrender.com](https://bilty-broker.onrender.com), paid quote: [`/quote?from=JNPT&to=BHIWANDI&size=40ft`](https://bilty-broker.onrender.com/quote?from=JNPT&to=BHIWANDI&size=40ft) (x402, listed in the Blocky402 bazaar)                                                                                                                          |
| Agent card and identity   | [A2A agent card](https://bilty-broker.onrender.com/.well-known/agent-card.json), [ERC-8004 registration file](https://bilty-broker.onrender.com/.well-known/agent-registration.json), ERC-8004 agent **#387** on Hedera testnet ([registration tx](https://hashscan.io/testnet/transaction/0x8f14adefacf39532eafd84b3d9396de9fdea9f04956d20b33989e556b204d9ad)) |
| Carrier agents            | [bilty-carriers.onrender.com/carriers](https://bilty-carriers.onrender.com/carriers)                                                                                                                                                                                                                                                                            |
| Broker account (HashScan) | [0.0.11745991](https://hashscan.io/testnet/account/0.0.11745991)                                                                                                                                                                                                                                                                                                |
| Carrier accounts          | [c1 0.0.11745992](https://hashscan.io/testnet/account/0.0.11745992), [c2 0.0.11745993](https://hashscan.io/testnet/account/0.0.11745993), [c3 0.0.11745995](https://hashscan.io/testnet/account/0.0.11745995)                                                                                                                                                   |
| HCS topics                | [jobs 0.0.11745997](https://hashscan.io/testnet/topic/0.0.11745997), [ledger 0.0.11745998](https://hashscan.io/testnet/topic/0.0.11745998), [decisions 0.0.11745999](https://hashscan.io/testnet/topic/0.0.11745999)                                                                                                                                            |
| Escrow contract           | [BiltyEscrow 0x8ae9...6f39](https://hashscan.io/testnet/contract/0x8ae99ce235d375f0b965569ef208b4b0b3db6f39)                                                                                                                                                                                                                                                    |
| ENS names (Sepolia)       | [bilty.eth](https://sepolia.app.ens.domains/bilty.eth), [broker.bilty.eth](https://sepolia.app.ens.domains/broker.bilty.eth), [c1](https://sepolia.app.ens.domains/c1.carriers.bilty.eth), [c2](https://sepolia.app.ens.domains/c2.carriers.bilty.eth), [c3](https://sepolia.app.ens.domains/c3.carriers.bilty.eth) `.carriers.bilty.eth`                       |
| Fleet registry (Sepolia)  | [carriers.bilty.eth registry 0xd188...eEB9](https://sepolia.etherscan.io/address/0xd1882380ace6667F79cd0e99d81e0E98e850eEB9)                                                                                                                                                                                                                                    |

### First real jobs (proof)

| Step                                                                                           | Transaction                                                                                                            |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Escrow funded with 1.6275 USDC                                                                 | [HashScan](https://hashscan.io/testnet/transaction/0x8923a672761e16ab680e4ec3d4343a59bf5db4244865bfc71147bc69285aba2e) |
| 30% to the carrier at pickup                                                                   | [HashScan](https://hashscan.io/testnet/transaction/0x19a90538443deeda0ee0bde105b25c1a05bc2a914862c5fd816aeea98ee1ed71) |
| 70% to the carrier and the fee to the broker at signed delivery                                | [HashScan](https://hashscan.io/testnet/transaction/0x03d899c228dd23e5358f9944ec8015f2a220d45894d5d374f93c6ef59b5dcf13) |
| Broker pays another team's agent over x402 (HBAR price feed)                                   | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796481845-035950743)                                   |
| Broker sells a lane quote over x402 (test buy by the demo shipper, booked as internal revenue) | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796492372-121446043)                                   |
| Broker writes the carrier's reputation to ENS with its delegated role                          | [Etherscan](https://sepolia.etherscan.io/tx/0x70f37b77e0e3e65077ce1b7f3010a03557f1c184989b48267c3b87777bbfcca1)        |

## How it works

```
Shipper posts a load (form or plain English)
  -> Broker discovers carriers from ENS (carriers.bilty.eth fleet registry, live)
  -> Each carrier agent bids, signing with the key in its ENS addr record
  -> One counter-offer round: target = median bid - 5% (rule), message written by Claude
  -> Policy engine (rules R1..R8) awards, asks for human approval, or rejects
  -> BiltyEscrow.createJob on Hedera; shipper funds price + fee in USDC
  -> Carrier signs pickup -> escrow pays 30%
  -> Receiver signs EIP-712 proof of delivery on their phone -> escrow pays 70% + broker fee
  -> Broker writes the carrier's new reputation to ENS (the only record it may edit)
Every step -> HCS jobs topic. Every revenue and cost line -> HCS ledger topic.
```

## Architecture

| Path                 | What it is                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/broker`        | Broker agent (Express): auctions, policy, escrow calls, HCS, ledger, x402 paid quotes, ENS      |
| `apps/carriers`      | Three carrier agents (Steady, Hustler, Express) with their own keys and cost models             |
| `apps/web`           | Next.js dashboard: load board, live auction, bilty receipt, job timeline, P&L, agents, POD page |
| `packages/contracts` | `BiltyEscrow.sol` (Hedera EVM), Hardhat tests, solc-js compile, deploy script                   |
| `packages/shared`    | Domain types, money maths, auction scoring, policy engine, pricing tiers, ledger, HCS, ENS ABIs |
| `scripts/hedera`     | Agent accounts, USDC association, HCS topics, ERC-8004 registration                             |
| `scripts/ens`        | ENSv2 setup: parent name, broker, carrier fleet subtree, records, delegation, suspension        |
| `specs/`             | Build plan, research decisions, design notes, AI usage notes                                    |

## Economic model

- **Revenue:** a broker fee on every job (500 bps by default, paid by the escrow at delivery), and per-call x402 payments for `GET /quote` from other agents.
- **Costs:** Hedera gas for every HCS message and contract call (exact `charged_tx_fee` from the mirror node, batched into one ledger line), Claude API calls (recorded as off-chain cost with token counts), and data bought from other agents over x402.
- **External vs internal:** every ledger line carries its counterparty. Payments from the builder's own wallets (the demo shipper, the carriers) are marked internal; the P&L shows revenue from other agents separately.
- **Runway and adaptive pricing:** runway = treasury (USDC + HBAR at the mirror node rate) / average daily cost. 14 days or more: fee 5%. 7 to 14: fee 7.5% and no optional paid data. 3 to 7: fee 10% and template messages instead of the LLM. Under 3 days: new loads are rejected and the broker says so.
- All money is integer minor units (`bigint`); the escrow splits 30/70 with the remainder going to the delivery tranche, so nothing is lost to rounding.

## How the agent decides

The LLM proposes and explains; deterministic rules decide. No model output moves money.

| Rule | Check                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------- |
| R1   | Broker paused (runway too low): reject                                                                      |
| R2   | No bids: reject                                                                                             |
| R3   | Drop invalid, expired, wrong-load, superseded, suspended, wrong-size, low-reputation or not-USDC-ready bids |
| R4   | Drop bids where price + fee exceeds the shipper's budget                                                    |
| R5   | Nothing left: reject                                                                                        |
| R6   | Highest score wins: 50% price, 20% ETA, 30% reputation (integer basis points)                               |
| R7   | Total at or above the shipper's approval threshold: wait for human approval                                 |
| R8   | Otherwise award                                                                                             |

Claude (Claude Haiku 5.5 through OpenRouter by default, or the Anthropic API) parses free-text loads into a structured load (lane and budget validated, budget capped), writes the counter-offer message (must contain the exact rule price) and explains the award (every USDC amount is checked against the policy result). Each has a template fallback. Code: `packages/shared/src/policy.ts`, `apps/broker/src/llm.ts`.

## Partner integrations

**Hedera**

- USDC escrow on Hedera EVM holding the HTS token through its ERC-20 facade, associated via HIP-719: `packages/contracts/contracts/BiltyEscrow.sol`
- Three HCS topics (jobs, ledger, decisions) with the broker as the only submitter: `scripts/hedera/src/create-topics.ts`, `apps/broker/src/hedera.ts`
- Revenue and cost ledger on HCS, rebuilt from the mirror node at startup: `apps/broker/src/ledger.ts`
- x402 on `hedera:testnet` through Blocky402 (paid `/quote`, bazaar listing, paying for inputs): `apps/broker/src/x402.ts`
- ERC-8004 agent identity on Hedera testnet: `scripts/hedera/src/register-agent.ts`, `apps/broker/src/agent.ts`
- Agent accounts with ECDSA keys and EVM aliases: `scripts/hedera/src/create-accounts.ts`

**ENS (ENSv2 on Sepolia)**

- Fleet subtree: `carriers.bilty.eth` has its own registry; the broker discovers carriers from its `LabelRegistered` events at runtime: `apps/broker/src/ens.ts`
- Bids, counter replies and pickups are EIP-712 signatures checked against each carrier's ENS address: `apps/broker/src/directory.ts`
- Each carrier owns its name and its own PermissionedResolver; the broker is granted only the `reputation` and `status` text records (Enhanced Access Control, `grantSetterRoles`): `scripts/ens/src/setup.ts`
- Records: ENSIP-26 agent context and endpoints, ENSIP-25 link to the ERC-8004 entry, ENSIP-28 Hedera account with signed consent, ENSIP-31 payment preference (USDC on Hedera): `packages/shared/src/ens.ts`
- Prune: reputation below the threshold sets `status=suspended` and the carrier disappears from the next auction; the fleet owner can also unregister the name: `scripts/ens/src/set-status.ts`

## Setup

Requirements: Node.js 22 or newer.

```bash
npm install
cp .env.example .env            # add SHIPPER_ACCOUNT_ID / SHIPPER_PRIVATE_KEY (a funded testnet account)
npm run build -w @bilty/shared
npm run setup:hedera            # broker + 3 carrier accounts, USDC association, 3 HCS topics
npm run deploy:escrow           # BiltyEscrow on Hedera testnet, associated with USDC
npm run setup:ens               # needs ENS_OWNER_PRIVATE_KEY with Sepolia ETH; registers the names
npm run dev:carriers            # terminal 1
npm run dev:broker              # terminal 2
npm run dev:web                 # terminal 3, then open http://localhost:3000
npm run demo:job                # one full job from the terminal
```

Checks: `npm run lint`, `npm run typecheck`, `npm test` (Hardhat escrow tests run in CI on Linux).

## Libraries and starters used

No starter kit or template. Every file was written during the hackathon.

| Library                                                                                                                                                                     | Used for                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| [TypeScript](https://www.typescriptlang.org/)                                                                                                                               | language                                 |
| [ESLint](https://eslint.org/), [typescript-eslint](https://typescript-eslint.io/), [globals](https://github.com/sindresorhus/globals)                                       | linting                                  |
| [Prettier](https://prettier.io/)                                                                                                                                            | formatting                               |
| [Vitest](https://vitest.dev/)                                                                                                                                               | unit tests                               |
| [@hiero-ledger/sdk](https://github.com/hiero-ledger/hiero-sdk-js)                                                                                                           | Hedera accounts, tokens, HCS             |
| [viem](https://viem.sh/)                                                                                                                                                    | EVM calls on Hedera and Sepolia, EIP-712 |
| [Hardhat 3](https://hardhat.org/) with hardhat-toolbox-viem                                                                                                                 | contract tests                           |
| [solc-js](https://github.com/ethereum/solc-js)                                                                                                                              | compiling the contract locally           |
| [OpenZeppelin Contracts](https://openzeppelin.com/contracts)                                                                                                                | SafeERC20, EIP712, ECDSA                 |
| [x402](https://github.com/coinbase/x402) (`@x402/*` packages)                                                                                                               | paid HTTP on hedera:testnet              |
| [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript)                                                                                          | Claude API                               |
| [Express](https://expressjs.com/), [cors](https://github.com/expressjs/cors), [zod](https://zod.dev/), [dotenv](https://github.com/motdotla/dotenv), [tsx](https://tsx.is/) | services                                 |
| [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/)                                                                       | dashboard                                |
| [qrcode](https://github.com/soldair/node-qrcode)                                                                                                                            | QR code for the delivery page            |

## Disclosures

- **Prior work:** before this hackathon I built web3Faregate, which also used x402 on Hedera and ENSv2. No code from it is reused here. Everything in this repo was written after Dec 3, 2026, 10:30pm IST.
- **Pre-existing account:** Hedera testnet account `0.0.10455775` was created before the hackathon (Sep 10, 2026). It is used only as the demo shipper and to fund the new agent accounts, never as the broker. Its payments are tagged as internal revenue in the ledger. All agent accounts (broker, carriers) and the topics and contract were created during the hackathon.
- **Planning docs:** `specs/` holds the build plan, research notes written before hacking started, and the AI usage notes. The planning docs contain no implementation code.
- **Demo keys:** the dashboard has clearly labelled demo buttons (demo shipper funds, demo receiver signs, runway simulator). Real wallets (MetaMask) work for funding and signing too.

## License

[MIT](LICENSE)
