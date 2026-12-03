# Dispatch: Build Plan and Agent Prompt

ETHGlobal Agentic Markets, From Scratch track. Solo build (Sourav Malviya).
Hacking: Thu Dec 3, 10:30pm IST. Submission deadline: Sun Dec 6, 10:30pm IST (12:00pm EST).
Target: submit by Sun Dec 6, 6:00pm IST.

---

## 0. How to work with me (read first)

You are my pair engineer for a 72-hour hackathon. Follow these rules for the whole build:

1. Work phase by phase and step by step. Never jump ahead to a later phase.
2. For every file you create or change, explain in short: what it is, how it works, why it exists in the product.
3. After each step, stop and give me a suggested commit message. I commit and push myself. Small, frequent commits matter: ETHGlobal can disqualify projects with large single commits.
4. Never use em dashes in code comments, docs, or UI copy.
5. Everything in this repo is written after Dec 3, 10:30pm IST. Do not paste in code from any earlier project of mine. Open source libraries and starter kits are fine, but list every one in README under "Libraries and starters used".
6. Keep `specs/` in the repo: this file, plus any later prompts and decisions. Keep `AI_USAGE.md` updated with which files or parts were AI-assisted. Both are required by ETHGlobal rules.
7. Testnets only. Never point anything at mainnet unless I explicitly say so.
8. Money is always integer minor units (USDC has 6 decimals, so 1 USDC = 1,000,000). No floats for money.
9. Core principle: the LLM proposes and explains, deterministic rules decide. No model output ever moves money directly.
10. If a library, endpoint or contract address is unknown or unverified, stop and ask me rather than guessing.

---

## 1. Product

**Dispatch: an agent-run freight market for moving shipping containers.**

Today in India, moving an import container from port or CFS to a factory runs on phone calls. A broker (middleman) takes the job from the shipper, calls transporters for quotes, haggles, books a truck, then chases proof of delivery and payment for weeks. The broker keeps a margin.

Dispatch replaces that with agents:

- **Shipper** (human or agent) posts a load: route, container size (20ft/40ft), pickup window, max budget.
- **Dispatch Broker agent** (the star): takes the job, runs a short auction among carrier agents, picks the winner by owner rules, locks payment in escrow, tracks the job, releases payment in stages, and keeps a brokerage fee. It pays its own running costs from what it earns.
- **Carrier agents** (2 to 3): each has a truck, a cost model and a personality. They bid with price and ETA, and can counter once.
- **Receiver**: signs proof of delivery on a simple mobile page at drop.

Payment flow: shipper funds escrow in USDC on Hedera, 30% released to the carrier at pickup, 70% at signed proof of delivery, broker fee released at delivery. Refund to shipper on timeout before pickup.

Every event (load posted, bids, award, pickup, delivery, payments, broker revenue and costs) is recorded on Hedera Consensus Service. Every party has an ENS name; carriers build public reputation in their ENS records.

One-line pitch: "I'm a freight middleman. I built an agent that does my job, and pays its own way."

---

## 2. Prize strategy (max 3 partner prizes per project)

A partner with several tracks counts as one partner prize, so all Hedera tracks use one slot.

### Slot 1: Hedera ($15k pool). Primary: Most Profitable Agent ($4k/$2k/$1k). Secondary: Smartest DeFi Agent ($4k/$2k/$1k)

Most Profitable Agent requirements (the Dispatch Broker is a "subcontracting agent": takes a job, hires other agents, keeps the margin):
- Agent has its own Hedera account that both earns and spends: receives at least one payment for work done AND pays for at least one of its own inputs.
- Revenue and cost ledger for the demo period, transactions viewable on HashScan.
- Revenue must come from counterparties other than me. Payments from my own wallets do not count.
- Public GitHub repo, README covering setup, architecture and economic model.
- Demo video of 5 minutes or less showing it earning and spending.
- Extra points we will target: ledger published on HCS; earning from other teams' agents; discoverable by other agents (directory, MCP or A2A card); on-chain agent identity (HCS-14 or ERC-8004); adaptive pricing as balance changes.

Smartest DeFi Agent requirements (secondary, only via the broker's treasury):
- AI agent decides on and executes at least one DeFi action on Hedera testnet (trade, order, deposit).
- README explains how the agent makes decisions.
- Extras we already cover: guardrails and human approval, decision audit trail on HCS, multiple agents coordinating or competing, paying for its own data via x402.

Not available to us (Continuity track only): "Built on Hedera" $1k, Uniswap continuity $2k.

### Slot 2: ENS, Best Integration of AI Agents with ENSv2 ($2k/$1.5k/$1k/$500)

- ENS must clearly improve identity or discoverability, not be cosmetic.
- Agent names registered on Sepolia (mainnet is bonus) and must resolve.
- Functional demo, no hard-coded values. Must submit a working live demo link; video alone does not qualify.
- Ideas they list that we use: agent fleet as a subtree of our namespace; spawn and prune agents; Enhanced Access Control to delegate record edits to an agent; publish what an agent does and how to reach it (MCP/A2A); link name to on-chain agent registry entry (ENSIP-25); agent text records (ENSIP-26); name-owned accounts with signed consent (ENSIP-28); payment preferences, which asset and chain to be paid in (ENSIP-31).

### Slot 3: optional, decide on Saturday 4pm IST

Only if Phases 1 to 4 are done. Best candidate: ParticleCS Bloxchain ($1k/$500/$250): governed account with an allowed action and a rejected action enforced on-chain, deployed on Sepolia (officially supported). Use: the shipper's company account where large job budgets wait for review before approval. Requires @bloxchain/contracts and @bloxchain/sdk, official addresses, feedback form, 2 to 4 min video.
Skip Uniswap (not on Hedera, would cost a full day) and Tachi (Bitcoin Signet, another chain).

### Finalist (top 10)

Judged on Technicality, Originality, Practicality, Usability (UI/UX/DX), WOW factor. Live judging: 4 min demo plus 3 min Q&A.

---

## 3. Architecture

### Chains
- **Hedera testnet**: agent accounts, USDC payments (HTS token), escrow contract (Hedera EVM, chain id 296), HCS topics, x402 payments, DeFi action.
- **Ethereum Sepolia**: ENS names and records (read live via viem).

### Repo layout (npm or pnpm workspaces, TypeScript everywhere, Node 22+)

```
apps/web         Next.js dashboard: load board, live auction, job timeline, broker P&L, agent profiles, shipper "post a load" form, receiver POD page
apps/broker      Dispatch Broker agent service (Express or Fastify): x402 endpoints, auction, policy, escrow calls, HCS writes, treasury
apps/carriers    Carrier agents (one process, config per carrier): listen for loads, bid, counter, confirm pickup
packages/contracts  Solidity escrow for Hedera EVM (Hardhat), tests, deploy script
packages/shared  Domain types, pure policy engine, auction scoring, pricing, ledger math (unit tested)
scripts/hedera   Create and fund accounts, associate USDC, create HCS topics
scripts/ens      Register subnames, set agent records, delegate record rights, suspend (prune) a carrier
specs/           This plan, later prompts, DECISIONS.md
```

### Main components

1. **Policy engine** (`packages/shared/policy.ts`): pure function. Inputs: load, bids, shipper policy (max budget, min carrier reputation, approval threshold), broker state. Output: award decision or "needs human approval" or "reject" with reasons. Fully unit tested.
2. **Auction** (`apps/broker/auction`): open a bid window (for demo, 60 to 90 seconds). Score = price weight + ETA weight + reputation weight. One counter-offer round where the LLM writes the negotiation message but the counter price comes from a rule (e.g. target = median bid minus X%). The LLM writes a plain-English explanation of why the winner won.
3. **Escrow contract** (`packages/contracts/DispatchEscrow.sol`): `createJob(jobId, shipper, carrier, amount, brokerFee, pickupDeadline)`, `fund`, `confirmPickup` (releases 30% to carrier, called by broker after carrier and shipper confirm), `confirmDelivery(podSignature)` (verifies receiver signature, releases 70% to carrier and fee to broker), `refund` after deadline if no pickup, `flagDispute`. Events for every state change.
4. **Proof of delivery**: receiver opens `/pod/[jobId]` on a phone, connects a wallet (or uses a one-time demo key), signs a typed message `{jobId, containerNo, deliveredAt}`. Contract or broker verifies the signer is the receiver set at job creation.
5. **HCS topics**: `dispatch-jobs` (every job event), `dispatch-ledger` (broker revenue and costs, one message per transaction with the HashScan tx id), `dispatch-decisions` (policy decisions with reasons). The dashboard reads these via Mirror Node.
6. **x402 revenue**: broker sells `GET /quote?from=JNPT&to=Bhiwandi&size=40ft` (lane rate estimate) behind x402 on `hedera:testnet` via the Blocky402 facilitator. Other teams' agents can pay and call it. Booking a load also pays the broker fee.
7. **x402 costs**: broker pays for its own inputs: LLM inference and/or route data (distance, tolls) from an x402-paid provider. If no third-party x402 inference exists on Hedera testnet, buy data from another team's agent or a public x402 service and document it.
8. **Adaptive pricing**: broker fee % moves with runway (balance divided by average daily cost): low runway raises fee and cuts optional spend; very low runway pauses new jobs gracefully and says so on its ENS record and dashboard.
9. **Treasury (DeFi action)**: when the broker's USDC balance crosses a threshold, the agent decides whether to swap part into HBAR (for gas) on a Hedera DEX (SaucerSwap if it works on testnet), within hard limits. Decision and reasons go to HCS.
10. **Identity (ENS on Sepolia)**:
    - Parent name, e.g. `dispatchfreight.eth`. Subtree: `broker.dispatchfreight.eth`, `c1.carriers.dispatchfreight.eth`, `c2...`, `c3...`.
    - ENSIP-26 agent text records: description, capabilities (`quote`, `book`), service endpoint, MCP or A2A card URL.
    - ENSIP-25: link name to the agent's registry entry (HCS-14 or ERC-8004, whichever is verifiable in Phase 0).
    - ENSIP-28: list the agent's Hedera account with signed consent.
    - ENSIP-31: payment preference = USDC on Hedera.
    - Reputation record per carrier (jobs done, on-time %, disputes), updated by the broker after each job using Enhanced Access Control delegation (broker can edit only that record).
    - Prune loop: a carrier below the reputation threshold gets `status=suspended` and is excluded from auctions.
    - Discovery: broker and shipper find carriers through ENS (subname listing via subgraph, or a directory record on the parent read live). No hard-coded addresses anywhere.
11. **LLM**: Claude API or OpenRouter with structured outputs. Uses: parse a free-text load ("40ft from JNPT to Bhiwandi tomorrow morning, max 20 USDC"), carrier negotiation messages, award explanations, treasury reasoning text. Every structured output is validated and clamped before the policy engine sees it.
12. **Storage**: Postgres (Neon free tier) with Prisma, or SQLite locally. HCS and the chain are the public record; the DB is a cache.
13. **Hosting**: broker and carriers on Render or Railway (must stay always on, the Hedera prize wants the agent to keep running without top-ups), web on Vercel.

### UI (Usability and WOW are 40% of judging, make it beautiful)
- Dark, clean design (Tailwind plus shadcn/ui). One accent color.
- **Load board**: open loads as cards with route, container, budget, countdown.
- **Live auction view**: bids animate in per carrier (ENS name, avatar, price, ETA, reputation), counter-offer shown as a chat bubble, winner highlighted with the rule-based reason.
- **Job timeline**: Posted, Awarded, Funded, Picked up, Delivered, Paid. Each step links to HashScan and the HCS message.
- **Broker P&L**: revenue vs cost chart, runway, current fee %, ledger table with HashScan links. This is the money shot for "Most Profitable Agent".
- **Agent profiles**: ENS name, records, reputation, payment preference, linked Hedera account.
- **POD page**: mobile-first, one big "Confirm delivery" button.
- Optional: show INR equivalent next to USDC using a clearly labelled demo rate.

---

## 4. Phase-wise plan (IST)

### Phase 0. Before 10:30pm Thu: setup and research only, no project code
- Create project on the ETHGlobal dashboard (name, category, emoji).
- Optional: join the Idea Brainstorming and Team Formation session at 8:30pm IST to find a frontend teammate. Finalist payout is 250 USDC solo vs 1,000 USDC per person for teams of 3 to 5.
- Create Hedera testnet accounts in the Hedera portal: broker, carrier x3, demo shipper, demo receiver. Fund with the faucet. Note account ids (never commit keys).
- Get Sepolia ETH.
- Read: Hedera Agent Kit JS, Blocky402 facilitator, Scaffold HBAR, Hedera Skills, ENSv2 overview, ENSIP-25, 26, 28, 31, ens-cli.
- Verify and write the answers into `specs/DECISIONS.md` once the repo exists:
  1. Can a Hedera EVM contract hold and transfer HTS USDC on testnet (token association for contracts)? If not, fallback: escrow via Hedera scheduled transactions with a threshold key.
  2. Which x402 inference or data providers accept payment on hedera:testnet? (Ask in Hedera Discord.)
  3. Does SaucerSwap (or another DEX) work on Hedera testnet for the treasury swap?
  4. HCS-14 or ERC-8004 on Hedera testnet: which one can we register an agent in today?
  5. How to list subnames under an ENSv2 parent (subgraph or directory record).
  6. Are Hedera Agent Accounts (on-chain spend limits) usable on testnet? If yes, use one for the broker.

### Phase 1. Thu 10:30pm to Fri 3:00am: foundation
1. `git init`, workspaces, TypeScript config, lint, `.env.example`, README skeleton, `specs/`, `AI_USAGE.md`. Commit.
2. Register ENS parent name on Sepolia (first thing after start).
3. `scripts/hedera`: associate USDC to all accounts, create the 3 HCS topics, print ids. Commit.
4. `packages/shared`: domain types (Load, Bid, Job, Carrier, LedgerEntry), money helpers, policy engine with unit tests. Commit.
5. `packages/contracts`: DispatchEscrow with tests (happy path, refund on timeout, wrong POD signer rejected), deploy to Hedera testnet. Commit.
Done when: escrow deployed, a scripted job goes fund, pickup, delivery on testnet, and the tx shows on HashScan.
Sleep 3am to 9am.

### Phase 2. Fri 9:00am to 9:00pm: the market loop, end to end in the terminal
1. Broker service: `POST /loads`, auction runner, policy check, escrow calls, HCS writes for every event. Commit per endpoint.
2. Carrier agents: subscribe to new loads (poll or SSE), bid from a cost model (distance x rate x truck type + personality margin), one counter round. Commit.
3. LLM layer: free-text load parsing, negotiation messages, award explanation, all validated. Commit.
4. POD flow: receiver signature, broker submits to escrow. Commit.
5. Script `npm run demo:job` that runs one full job from post to paid.
Done when: one command runs a complete job with 3 competing carriers, real USDC moves on Hedera testnet, and all events are on HCS.

### Phase 3. Fri 9:00pm to Sat 2:00am: ENS identity and discovery
1. `scripts/ens`: create subtree (broker, carriers), set ENSIP-26 records, ENSIP-28 accounts with consent signatures, ENSIP-31 payment preference, ENSIP-25 registry link. Commit.
2. Enhanced Access Control: delegate the reputation record of each carrier to the broker. Commit.
3. Broker discovers carriers via ENS at runtime (remove any local carrier list). Commit.
4. Reputation update after each job, suspend (prune) below threshold, suspended carriers excluded from auctions. Commit.
Done when: deleting a carrier's ENS record removes it from the next auction with no code change, and all names resolve on Sepolia.
Sleep 2am to 8am.

### Phase 4. Sat 8:00am to 4:00pm: make the agent pay its own way
1. x402 paid `/quote` endpoint on hedera:testnet via Blocky402. Commit.
2. Broker pays for its own inputs via x402 (inference or data). Commit.
3. Ledger: every revenue and cost written to `dispatch-ledger` HCS topic with HashScan tx ids; P&L and runway computed from it. Commit.
4. Adaptive pricing and graceful pause. Commit.
5. Treasury DeFi action with hard limits, reasons to `dispatch-decisions`. Commit.
6. Publish an agent card (A2A or MCP) and add its URL to the broker's ENS record.
7. Deploy broker and carriers (Render/Railway) and web (Vercel). Live links in README.
8. **Get real counterparties**: post in the ETHGlobal and Hedera Discord channels: "Dispatch broker sells freight lane quotes over x402 on Hedera testnet, here is the agent card and a 3-line example." Aim for at least 3 other teams paying. Pay for at least one other team's x402 service too.
Done when: HashScan shows the broker receiving payments from wallets that are not mine and paying for its own inputs, and the dashboard P&L matches HCS.
Checkpoint 4:00pm: decide on the optional third prize. If any of Phases 1 to 4 is unfinished, skip it.

### Phase 5. Sat 4:00pm to midnight: UI that wins Usability and WOW
Build the screens in section 3 "UI" in this order: job timeline, live auction, broker P&L, agent profiles, load board, POD page. Every number on screen comes from the chain, HCS, or ENS, never hard-coded. Commit per screen.
Done when: a judge can open the live link, post a load, watch the auction, approve, and see payments land, without reading docs.

### Phase 6. Sun 8:00am to 6:00pm: harden and submit
- 8am to 12pm: bug fixes only, rerun the full flow 3 times on the live deployment. Code freeze at 12pm.
- README: problem, how it works, architecture diagram, economic model (revenue sources, costs, fee logic, runway), how the agent decides (policy plus LLM role), sponsor integrations with file references, live links, HashScan and HCS links, "Libraries and starters used", "What is AI-assisted" (link AI_USAGE.md).
- Demo video, 2 to 4 minutes, 720p or higher, my own voice, recorded on a laptop, not sped up. Script:
  1. 0:00 to 0:20 Problem: freight brokering in India runs on phone calls.
  2. 0:20 to 1:40 Live: post a load, carriers bid with ENS names, counter-offer, award with reason, escrow funded.
  3. 1:40 to 2:30 Pickup, POD signed on phone, staged payments on HashScan, HCS timeline.
  4. 2:30 to 3:20 Broker P&L: revenue from other teams, costs it paid, runway, adaptive fee, treasury decision.
  5. 3:20 to 3:50 ENS: fleet subtree, records, reputation, pruning a bad carrier.
- Submission form: select Hedera and ENS (plus third only if done). For each partner, explain the integration with file links and give feedback.
- Submit by 6:00pm IST. Deadline 10:30pm IST.

---

## 5. Cut list if behind (in this order)
1. Optional third prize.
2. Treasury DeFi action (loses only the secondary Hedera track).
3. Prune loop (keep reputation records).
4. Counter-offer round (keep sealed bids).

Never cut: real Hedera testnet payments, escrow, HCS ledger, ENS live resolution, revenue from non-builder wallets, live demo link, demo video.

---

## 6. Start now

Begin with Phase 1, step 1. Before writing any code, ask me for the Phase 0 verification results so we can record them in `specs/DECISIONS.md`. Then give me the folder structure and the first files, explaining each one.
