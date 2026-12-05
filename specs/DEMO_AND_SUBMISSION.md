# Demo, Video and Submission Prep

> Planning document, written Thu Dec 3 2026 BEFORE hacking started (10:30pm IST). Drafts to fill in and adjust on Sunday.
> AI-assisted (drafted with Claude Code). Narration is a draft for Sourav to rewrite in their own words and record in their own voice.

## 1. Proof checklist (what judges must be able to see)

### Hedera: Most Profitable Agent

| Requirement | Evidence we show | Where |
|---|---|---|
| Agent has its own Hedera account that earns | HashScan of broker account: USDC fee in from escrow, x402 payments in | video 2:30, README links |
| Agent pays for at least one of its own inputs | HashScan: x402 payment out to another team's service; gas fees | video 2:45, ledger |
| Revenue and cost ledger, viewable on HashScan | `bilty-ledger` HCS topic, every line has a tx id | dashboard P&L, README |
| Revenue from counterparties other than me | list of external payer accounts with team names; P&L "external revenue" line | dashboard, README table |
| Public repo, README with setup, architecture, economic model | README sections 3 to 6 | GitHub |
| Video of 5 min or less, earning and spending | this script (target 3:50) | submission |
| Extras: HCS ledger, other teams' agents, discoverability, on-chain identity, adaptive pricing | HCS topics, bazaar listing + A2A card + ENS, ERC-8004 registration, fee tiers | video 2:30 to 3:20 |

### Hedera: Smartest DeFi Agent (secondary)

| Requirement | Evidence |
|---|---|
| Agent decides and executes a DeFi action on testnet | treasury swap tx on HashScan + `bilty-decisions` TREASURY message |
| README explains how it decides | README "How the agent decides" |
| Extras | guardrails + human approval, HCS audit trail, competing carrier agents, x402 data purchase |

### ENS: Best Integration of AI Agents with ENSv2

| Requirement | Evidence |
|---|---|
| ENS clearly improves identity or discoverability | carriers found only through ENS; bids authenticated against ENS address; reputation lives in ENS |
| Names on Sepolia resolve | sepolia.app.ens.domains links for every name |
| No hard-coded values | live demo: suspend a carrier in ENS, next auction excludes it with no code change |
| Working live demo link (video alone does not count) | Vercel URL in submission |
| Ideas used | subtree fleet, spawn and prune, EAC delegation of `reputation`, ENSIP-25/26/28/31 records |

## 2. Demo video script (target 3:50, hard max 4:00)

Record on the laptop, 1080p (at least 720p), own voice, real speed, no music over the voice.

| Time | Screen | Narration (draft) |
|---|---|---|
| 0:00 to 0:20 | title card, then a photo or map of JNPT port | "In India, every container that leaves a port moves on a paper bilty, the lorry receipt. Behind it is a broker making a dozen phone calls and chasing payment for weeks. I built an agent that does the broker's job, and pays its own way. It is called Bilty." |
| 0:20 to 0:45 | dashboard, post a load in free text | "A shipper posts a load in plain English. The broker agent parses it, checks it against the shipper's rules and opens an auction." |
| 0:45 to 1:20 | live auction: bids animate in with ENS names | "Carrier agents are found through ENS, not a list in my code. Each bid is signed, and the broker checks the signer against the carrier's ENS address. One counter-offer round: the price comes from a rule, the message from the LLM." |
| 1:20 to 1:40 | award card with reason, escrow funded, HashScan | "A deterministic policy picks the winner. The LLM only explains why. The shipper funds escrow in USDC on Hedera." |
| 1:40 to 2:05 | carrier confirms pickup, 30% lands on HashScan | "At pickup, 30 percent is released to the carrier automatically." |
| 2:05 to 2:30 | phone: POD page, receiver taps Confirm | "At the factory gate, the receiver signs proof of delivery on their phone. The contract checks the signature, pays the carrier the rest and pays the broker its fee." |
| 2:30 to 3:00 | broker P&L, ledger table, HashScan of broker account | "This is the broker's own account. Revenue: job fees, and lane quotes bought over x402 by other teams' agents. Costs: data it buys from other agents, and gas. Every line is on Hedera Consensus Service." |
| 3:00 to 3:20 | runway gauge, fee tier, treasury decision on HCS | "When runway drops, the fee goes up and optional spending stops. When it holds spare USDC, it swaps some for gas, inside hard limits." |
| 3:20 to 3:45 | ENS: fleet subtree, records, suspend c2, rerun auction | "Every agent has an ENS name with its endpoints, payment preference and reputation. The broker can edit only the reputation record. A carrier that keeps delivering late gets suspended, and it is gone from the next auction." |
| 3:45 to 3:50 | logo + live link | "Bilty. Freight brokering run by agents, with real escrow and a public ledger." |

### Recording checklist

- Clean browser profile, zoom 125%, hide bookmarks and notifications, dark theme.
- Pre-open tabs: dashboard, HashScan broker account, HashScan escrow, HCS topics, ENS app for each name, phone mirror for POD.
- Fund the shipper with USDC at least 2 hours before recording (faucet limit 20 USDC per 2h).
- Do one full dry run on the live deployment right before recording.
- Record in segments if needed, but do not speed up footage.
- Upload, check audio and resolution, then submit.

## 3. Live judging (4 min demo + 3 min Q&A)

- Same flow as the video, but start with a load already in BIDDING so the auction finishes inside 90 seconds.
- Keep a second load pre-funded and picked up, ready for the POD step on the phone.
- Backup: short pre-recorded clip of each step in case testnet is slow.

### Likely questions

| Question | Short answer |
|---|---|
| Why the name "Bilty"? | A bilty is the lorry receipt every truckload in India moves on. Bilty turns that paper trail into agents: auction, escrow and signed proof of delivery. |
| Is the LLM deciding where money goes? | No. Policy engine and escrow decide. The LLM parses text and writes explanations, and its outputs are validated and clamped. |
| Is the revenue real? | Yes. External payer accounts are listed with team names, each payment is on HashScan, and my own wallets are tagged internal. |
| What stops the broker from taking escrow funds? | The contract pays only the carrier and broker set at job creation, only per state, and delivery needs the receiver's signature. |
| What if a carrier never shows up? | No pickup before the deadline: anyone can trigger a full refund to the shipper. |
| How do you stop a fake POD? | The contract recovers the signer and requires the receiver address fixed at job creation. |
| Why ENS rather than a database? | Carriers own their names, endpoints and keys; the broker gets only the reputation record. Anyone can discover and verify the fleet without trusting me. |
| Why Hedera? | Low, fixed fees for many small payments and messages, native USDC, and HCS as a cheap public ledger. |
| How does the agent stay alive? | Fees and x402 sales fund its costs; runway drives its fee and its spending; it pauses itself before running out. |
| Real-world path? | Start with one CFS-to-industrial-area lane, carriers on WhatsApp front ends, INR on-ramp for payouts. |
| What is not production-ready? | Testnet only, demo receiver key, simple dispute handling, no GST/e-way bill integration yet. |

## 4. Submission form drafts

- Name: Bilty
- Tagline: AI agents that broker India's container trucking
- Short description (under 100 chars): "An AI freight broker that auctions container trucks, escrows USDC and pays its own way."
- Description (draft): "Bilty, named after the lorry receipt every Indian truckload moves on, is an agent-run freight market for moving shipping containers from Indian ports to factories. A broker agent takes a shipper's load, finds carrier agents through ENS, runs a short auction with one counter-offer round, and picks a winner with a deterministic policy. Payment sits in a USDC escrow on Hedera: 30% to the carrier at pickup, 70% when the receiver signs proof of delivery on their phone, and the broker's fee at delivery. Every event, revenue line and decision is published on Hedera Consensus Service. The broker sells lane quotes to other agents over x402, buys its own inputs over x402, adjusts its fee to its runway, and keeps carrier reputation in ENS records it is allowed to edit and nothing else."
- How it's made (fill in Sunday): stack, the policy vs LLM split, escrow design, ENS delegation pattern, hacky bits.

### Partner sections

- Hedera, how we use it (fill file paths on Sunday): escrow on Hedera EVM holding HTS USDC (`packages/contracts`), HCS topics for jobs, ledger and decisions (`apps/broker`, `scripts/hedera`), x402 via Blocky402 for revenue and costs (`apps/broker`), ERC-8004 registration on Hedera testnet, treasury action on SaucerSwap.
- ENS, how we use it: fleet subtree with its own registry, per-carrier resolvers with key-scoped delegation (EAC), discovery from registry events, bid authentication against ENS addresses, ENSIP-25/26/28/31 records (`scripts/ens`, `apps/broker`).

## 5. Friction log (partner feedback, keep adding during the build)

### Hedera
- No x402 inference or data provider accepts hedera:testnet yet; the Blocky402 bazaar shows only two demo services. Hard to show an agent paying for real inputs.
- The Blocky402 GitHub link from its docs returns 404.
- SaucerSwap testnet has no pool for Circle testnet USDC (0.0.429274), so testnet DeFi agents cannot swap the USDC they earn.
- Two SDK package names (`@hashgraph/sdk` and `@hiero-ledger/sdk`) are confusing for newcomers.
- Docs do not say whether a contract deployed through the JSON-RPC relay can be given auto-association slots.
- Agent Accounts (on-chain spend limits) are announced but not on public testnet yet.

### ENS
- `grantSetterRoles` and `register` have no Solidity signatures in the docs, only prose and examples.
- No way to enumerate ENSv2 subnames; the Sepolia subgraph covers ENSv1 only. Every team has to build its own event indexer.
- Three Universal Resolver addresses are listed for Sepolia with no guidance on which to use.
- Key-scoped resolver roles apply across all names on a resolver, so delegating one record of one name needs a resolver per name. A documented pattern would help.
- ENSIP-28 and ENSIP-31 have no example for EVM-compatible chains other than Ethereum and Base (Hedera works via chain id 296, but an example would save time).

## 6. Discord post for counterparties (post Friday night once `/quote` is live)

> Bilty broker agent sells freight lane quotes over x402 on Hedera testnet (Blocky402), listed in the bazaar.
> `GET <broker-url>/quote?from=JNPT&to=BHIWANDI&size=40ft`, 0.05 USDC per call.
> Agent card: `<broker-url>/.well-known/agent-card.json`, ENS: broker.bilty.eth, how-to: `<web-url>/developers`.
> Our broker already buys from other teams over x402 (HBAR price feed). Happy to buy from your service too, reply with your endpoint.

## 7. README outline

1. What Bilty is (2 lines + screenshot)
2. Live links: dashboard, broker, HashScan accounts, HCS topics, ENS names
3. How it works (job lifecycle diagram)
4. Architecture (diagram from DESIGN.md section 1)
5. Economic model: revenue sources, costs, fee logic, runway, external vs internal revenue
6. How the agent decides: policy rules, LLM role, guardrails, human approval
7. Sponsor integrations with file references (Hedera, ENS)
8. Setup (env, scripts, run locally)
9. Libraries and starters used
10. What is AI-assisted (link AI_USAGE.md)
