# Bilty: Technical Design

> Planning document, written Thu Dec 3 2026 BEFORE hacking started (10:30pm IST). It describes what we will build; it contains no implementation code.
> AI-assisted (drafted with Claude Code from DISPATCH_BUILD_PLAN.md and DECISIONS.md). Numbers marked "default" are tunable constants.

## 1. System overview

```
                   ENS on Sepolia (names, records, reputation, discovery)
                        ^ read live           ^ write (broker: reputation/status only)
                        |                     |
 Shipper (web/agent) -> | Broker agent (Express) ----notify----> Carrier agents (endpoints from ENS)
   POST /loads          |  auction, policy,   <---signed bids---
                        |  ledger, treasury
 Other teams' agents -->|  GET /quote (x402, paid)
                        |  pays other agents via x402 ----------> other teams' x402 services
                        |
                        +--createJob / confirmPickup / confirmDelivery--> BiltyEscrow (Hedera EVM, USDC)
                        +--every event / ledger line / decision-------> HCS topics (jobs, ledger, decisions)
 Receiver phone --EIP-712 POD signature--> Broker --> Escrow (verifies signer)
 Web dashboard <-- Mirror Node (HCS, balances, txs) + ENS (Sepolia) + Broker SSE (live auction)
```

Rule of the system: the LLM proposes and explains, deterministic code decides. No model output moves money.

## 2. Accounts and keys

All Hedera accounts are ECDSA secp256k1, so each has one 20-byte EVM address that also works on Sepolia.

| Role | Hedera account | Used for | ENS name |
|---|---|---|---|
| Broker | yes (ECDSA) | earns fees + x402 revenue, pays x402 + gas, calls escrow, writes HCS, registers in ERC-8004 | broker.<parent> |
| Carrier 1 to 3 | yes (ECDSA) | receives tranches, signs bids | c1/c2/c3.carriers.<parent> |
| Demo shipper | yes (ECDSA) | funds escrow (internal revenue, does not count as external) | none |
| Receiver | EVM key only | signs proof of delivery | none |
| ENS owner | Sepolia wallet | owns the parent name and the carriers subtree | <parent> |

Secrets live only in `.env` (never committed). `.env.example` lists names only.

## 3. Money model

- Unit: USDC minor units as `bigint`. 1 USDC = 1_000_000. No floats anywhere money is computed.
- Job price `P` = winning carrier bid (after counter round).
- Broker fee `F = floor(P * feeBps / 10_000)`. Shipper funds `P + F`. Policy requires `P + F <= maxBudget`.
- Pickup tranche `T1 = floor(P * 3_000 / 10_000)` (30%). Delivery tranche `T2 = P - T1` (absorbs rounding, no dust). Fee `F` paid to broker at delivery.
- Refund: if not picked up by `pickupDeadline`, shipper gets `P + F` back.
- Worked example: P = 4_200_000 (4.20 USDC), feeBps = 500. F = 210_000. Shipper funds 4_410_000. T1 = 1_260_000. T2 = 2_940_000. Broker gets 210_000.
- Demo scale: faucet gives 20 USDC per 2h per address, so demo loads are 2 to 6 USDC. INR is shown only with a clearly labelled demo rate.
- Revenue that counts for the Hedera prize must come from wallets that are not Sourav's. Every ledger line carries `counterparty` and `external: true|false`, and the P&L shows external revenue separately. Fees from the demo shipper are internal.

## 4. Job lifecycle

Off-chain status (broker DB, mirrored to HCS):

```
POSTED -> BIDDING -> COUNTER -> AWARDED ----------------> FUNDED -> PICKED_UP -> DELIVERED -> PAID
                             \-> NEEDS_APPROVAL -> AWARDED   \-> REFUNDED (deadline passed, no pickup)
                             \-> REJECTED                    FUNDED/PICKED_UP -> DISPUTED
```

On-chain status (escrow): `None -> Created -> Funded -> PickedUp -> Completed`, `Funded -> Refunded`, `Funded|PickedUp -> Disputed`.

| Transition | Trigger | Actor | Chain action | HCS (jobs topic) |
|---|---|---|---|---|
| -> POSTED | load submitted (form, API or parsed free text) | shipper | none | LOAD_POSTED |
| POSTED -> BIDDING | eligible carriers found via ENS and notified | broker | none | AUCTION_OPEN |
| bid received | signed bid verified against carrier's ENS address | carrier | none | BID |
| BIDDING -> COUNTER | bid window closed (default 60s) | broker | none | COUNTER (+ COUNTER_REPLY) |
| -> AWARDED / NEEDS_APPROVAL / REJECTED | policy engine | broker | `createJob` on award | AWARD (+ decisions topic POLICY) |
| NEEDS_APPROVAL -> AWARDED | shipper approves in UI | shipper | `createJob` | APPROVAL |
| AWARDED -> FUNDED | shipper approves USDC and calls `fund` | shipper | `approve`, `fund` | FUNDED |
| FUNDED -> PICKED_UP | carrier and shipper both confirm pickup | broker | `confirmPickup` pays T1 | PICKUP |
| PICKED_UP -> DELIVERED -> PAID | receiver signs POD | receiver, broker submits | `confirmDelivery` pays T2 + F | POD, PAID |
| FUNDED -> REFUNDED | deadline passed | anyone | `refund` | REFUND |
| -> DISPUTED | party flags | shipper/carrier/broker | `flagDispute` | DISPUTE |

## 5. Escrow contract: BiltyEscrow (Hedera EVM, Solidity)

| Function | Caller | Effect |
|---|---|---|
| `associateUsdc()` | anyone, once | contract associates itself with USDC (HIP-719 `associate()` on the token) |
| `createJob(jobId, shipper, carrier, receiver, amount, brokerFee, pickupDeadline)` | broker only | stores job in `Created` |
| `fund(jobId)` | shipper | `transferFrom(shipper, this, amount + brokerFee)`, state `Funded` |
| `confirmPickup(jobId)` | broker only | pays T1 to carrier, state `PickedUp` |
| `confirmDelivery(jobId, containerNo, deliveredAt, signature)` | anyone (signature is the auth) | verifies EIP-712 POD signed by `receiver`, pays T2 to carrier and fee to broker, state `Completed` |
| `refund(jobId)` | anyone | only if `Funded` and `block.timestamp > pickupDeadline`; returns `amount + brokerFee` to shipper |
| `flagDispute(jobId)` | shipper, carrier or broker | freezes payouts, state `Disputed` |

- Note vs the build plan: `createJob` also takes `receiver`, because the POD check needs to know who may sign.
- POD typed data: domain `{name: "BiltyEscrow", version: "1", chainId: 296, verifyingContract: escrow}`, struct `ProofOfDelivery{bytes32 jobId, string containerNo, uint64 deliveredAt}`.
- Events: `JobCreated`, `JobFunded`, `PickupConfirmed`, `DeliveryConfirmed`, `Refunded`, `DisputeFlagged`.
- Invariants: each tranche paid at most once; total paid out never exceeds total funded; state checks before transfers (checks, effects, interactions).
- Tests: happy path; refund after deadline; refund before deadline reverts; wrong POD signer reverts; double pickup reverts; non-broker `createJob` reverts; dispute blocks payouts.
- Gotcha: the carrier and broker must be associated with USDC or payouts revert. The policy engine excludes carriers whose Hedera account is not associated (checked on mirror node).

## 6. Auction and policy

### Auction (broker)

1. Discover eligible carriers from ENS (section 10): `status=active`, reputation at least the shipper minimum, supports the container size, USDC associated on Hedera.
2. Notify each carrier at its `agent-endpoint[a2a]` (from ENS) with the load. Bid window: 60s default (90s max).
3. Carrier bid: `{loadId, carrierName, price, etaMinutes, expiresAt}` signed with the carrier key. Broker accepts it only if the signer equals the ENS address record of `carrierName`. This is where ENS does real identity work.
4. One counter round: `target = median(prices) * (10_000 - counterBps) / 10_000`, counterBps default 500 (5%). Sent only to carriers above target. The LLM writes the message text; the number comes from the rule. Carrier accepts if `target >= floor price`, else keeps its bid. Reply window 20s.
5. Scoring in integer basis points:
   - `priceScore = minPrice * 10_000 / price`
   - `etaScore = minEta * 10_000 / eta`
   - `repScore = onTimeBps - disputes * 1_000` (floored at 0)
   - `score = (wPrice * priceScore + wEta * etaScore + wRep * repScore) / 10_000`, default weights 5_000 / 2_000 / 3_000
   - Tie-break: lower price, then earlier bid, then name.

### Policy engine (pure function in packages/shared)

Input: `load`, `finalBids`, `shipperPolicy {maxBudget, minReputationBps, approvalThreshold, weights}`, `brokerState {feeBps, paused}`.
Output: `{decision: award | needs_approval | reject, winner?, price?, fee?, reasons: [{code, detail}]}`.

| Rule | Check | Result code |
|---|---|---|
| R1 | broker paused | reject BROKER_PAUSED |
| R2 | no bids | reject NO_BIDS |
| R3 | drop bids: expired, suspended, below min reputation, wrong size, not associated | per-bid codes |
| R4 | drop bids where `price + fee > maxBudget` | OVER_BUDGET |
| R5 | nothing left | reject NO_ELIGIBLE_BIDS |
| R6 | pick highest score | WINNER |
| R7 | `price + fee >= approvalThreshold` | needs_approval HUMAN_APPROVAL_REQUIRED |
| R8 | otherwise | award |

Unit tests cover every rule, rounding, tie-breaks and the worked example in section 3.

### LLM roles (never decides money)

| Use | Output (validated with zod, then clamped) | Fallback if it fails |
|---|---|---|
| Parse free-text load | `{from, to, size: 20ft or 40ft, pickupWindow, maxBudget}`; lane must be in the known lane list, budget at most the hard cap | ask the user to use the form |
| Counter message | 1 to 2 sentences, must contain the exact target price | template sentence |
| Award explanation | 2 to 3 sentences from the policy reasons; numbers checked against the policy output | template built from reason codes |
| Treasury note | short reasoning text for the decision already made by rules | template |

## 7. Carrier agents

- One process, one config per carrier. Each exposes `POST /carriers/:name/loads` (its ENS `agent-endpoint[a2a]` points here).
- Cost model: `cost = fixed + perKm[size] * distanceKm`, scaled to demo USDC. `bid = cost * (10_000 + marginBps) / 10_000`. `floor = cost * (10_000 + minMarginBps) / 10_000`. ETA = readiness + distance / average speed.
- Personalities (default):
  - c1 "Steady": margin 12%, reliable ETA.
  - c2 "Hustler": margin 4%, bids low, delivers late. Its reputation falls, which drives the prune demo.
  - c3 "Express": margin 25%, fastest ETA.
- Demo lanes (approximate distances, to verify or replace with purchased route data): JNPT to Bhiwandi ~55 km, Nhava Sheva to Chakan ~150 km, Chennai Port to Sriperumbudur ~45 km, Mundra to Ahmedabad ~330 km.

## 8. HCS topics and messages

- Topics: `bilty-jobs`, `bilty-ledger`, `bilty-decisions`. Submit key = broker key (only the broker writes); anyone reads via the mirror node.
- Compact JSON, kept under 1024 bytes so each message is one chunk. Envelope: `{v: 1, t: <type>, ts: <unix ms>, job?: <jobId>, ...}`.

| Topic | Types | Key fields |
|---|---|---|
| jobs | LOAD_POSTED, AUCTION_OPEN, BID, COUNTER, COUNTER_REPLY, AWARD, APPROVAL, FUNDED, PICKUP, POD, PAID, REFUND, DISPUTE | jobId, carrier ENS name, price (minor units as string), eta, tx (Hedera tx id) |
| ledger | REV, COST | kind (broker_fee, x402_quote, x402_purchase, gas, llm_offchain, swap), amount, asset (USDC/HBAR), counterparty, external, tx, job? |
| decisions | POLICY, PRICING, TREASURY, SUSPEND | inputs hash, decision, reason codes, short LLM note |

- Gas the broker pays (HCS submits, contract calls) is a real on-chain cost: read `charged_tx_fee` from the mirror node and write a COST line.
- LLM spend is written as `llm_offchain` with token counts and list price, marked off-chain.

## 9. Adaptive pricing and pause

- `treasuryUsd = USDC + HBAR valued with the mirror node exchange rate`. `avgDailyCost` = trailing 3 days of COST lines (with a floor so day 1 is not zero). `runwayDays = treasuryUsd / avgDailyCost`.

| Tier | Runway | feeBps | Behaviour |
|---|---|---|---|
| healthy | >= 14 days | 500 | normal |
| tight | 7 to 14 | 750 | skip optional paid data |
| critical | 3 to 7 | 1000 | template text instead of LLM, no treasury swaps |
| paused | < 3 | n/a | reject new loads with BROKER_PAUSED; ENS `status=paused`; banner on dashboard |

- Tier changes go to the decisions topic and update the broker's ENS `status` text record (Sepolia write only on change).

## 10. ENS identity layout (Sepolia, ENSv2)

| Name | Owner | Resolver | Key records |
|---|---|---|---|
| `bilty.eth` (written `<parent>` below) | Sourav | PermissionedResolver | `agent-context` (what Bilty is), `url` |
| `broker.<parent>` | Sourav | broker's PermissionedResolver | `addr`, `agent-context`, `agent-endpoint[a2a]`, `agent-endpoint[web]`, `agent-registration[...ERC-8004 Hedera...][agentId]=1`, `accounts[296]` + consent, `payment-preference`, `status`, `fee-bps` |
| `carriers.<parent>` | Sourav | none needed | has its own UserRegistry (the fleet subtree) |
| `cN.carriers.<parent>` | carrier N key | carrier N's own PermissionedResolver | `addr`, `agent-context` (truck, personality), `agent-endpoint[a2a]`, `accounts[296]` + consent, `payment-preference`, `status`, `reputation` |

- Delegation (Enhanced Access Control): on each carrier resolver, the broker gets `grantSetterRoles` only for `setText(_, "reputation", _)` and `setText(_, "status", _)`. It cannot change the carrier's address or endpoints.
- `reputation` value: compact JSON `{"jobs":12,"onTimeBps":9166,"disputes":0}`, updated by the broker after each job.
- Discovery: resolve `carriers.<parent>` registry via the ETHRegistry, read its `LabelRegistered` events, drop expired or unregistered names, resolve records via the Universal Resolver, skip `status != active`. Only the parent name is configured; nothing else is hard-coded.
- Prune: below the reputation threshold the broker sets `status=suspended`, so the next discovery skips it. Hard prune: the fleet owner `unregister`s the subname. Spawn: a script deploys a resolver, registers `cN`, sets records, delegates keys.
- Identity link: the broker's ERC-8004 registration JSON lists the ENS name as a service, and the ENS `agent-registration` record points back, so the link is verifiable in both directions.

## 11. Broker HTTP API (Express)

| Method and path | Auth | Purpose |
|---|---|---|
| GET /health | none | uptime check for hosting |
| GET /.well-known/agent-card.json | none | A2A agent card (URL also in ENS) |
| GET /.well-known/agent-registration.json | none | ERC-8004 registration file |
| GET /quote?from&to&size | x402 (paid) | lane rate estimate, also listed in the Blocky402 bazaar |
| POST /loads | none for demo, x402 booking fee for agents (optional) | post structured or free-text load |
| GET /loads, GET /loads/:id | none | load board and detail |
| GET /loads/:id/stream | none (SSE) | live auction events for the UI |
| POST /loads/:id/bids | carrier signature checked against ENS | submit bid |
| POST /loads/:id/counter-reply | carrier signature | accept or hold counter |
| POST /jobs/:id/approve | shipper signature | human approval when policy requires it |
| POST /jobs/:id/pickup | carrier or shipper signature | pickup confirmations |
| POST /jobs/:id/pod | receiver EIP-712 signature | proof of delivery, broker submits to escrow |
| GET /ledger, GET /pnl | none | P&L and runway (also derivable from HCS) |

## 12. Dashboard data sources

| Screen | Data source |
|---|---|
| Job timeline | HCS jobs topic + escrow events (mirror node), HashScan links |
| Live auction | broker SSE + ENS (names, avatars, reputation) |
| Broker P&L | HCS ledger topic + broker balances (mirror node) |
| Agent profiles | ENS records (Sepolia) + ERC-8004 registry + Hedera account |
| Load board | broker API |
| POD page | broker API + wallet signature |

## 13. Environment variables (names only)

```
HEDERA_NETWORK, HEDERA_RPC_URL, MIRROR_NODE_URL
BROKER_ACCOUNT_ID, BROKER_PRIVATE_KEY
CARRIER1_ACCOUNT_ID, CARRIER1_PRIVATE_KEY (and 2, 3)
SHIPPER_ACCOUNT_ID, SHIPPER_PRIVATE_KEY
RECEIVER_PRIVATE_KEY
USDC_TOKEN_ID
HCS_TOPIC_JOBS, HCS_TOPIC_LEDGER, HCS_TOPIC_DECISIONS
ESCROW_ADDRESS
X402_FACILITATOR_URL
ERC8004_IDENTITY_REGISTRY, BROKER_AGENT_ID
SEPOLIA_RPC_URL, ENS_PARENT_NAME, ENS_OWNER_PRIVATE_KEY, ENS_UNIVERSAL_RESOLVER
ANTHROPIC_API_KEY, LLM_MODEL
DATABASE_URL
PUBLIC_BROKER_URL, PUBLIC_WEB_URL
```

## 14. Risks and fallbacks

| Risk | Impact | Fallback |
|---|---|---|
| Contract cannot self-associate USDC | escrow blocked | test first thing in Phase 1; try both association routes; last resort: scheduled transactions |
| Blocky402 does not settle USDC | x402 revenue | price `/quote` in HBAR (still revenue in the agent's own account) |
| No team sells x402 data | "pays for inputs" | buy from a demo service and document it; keep asking in Discord from Friday |
| Too few external payers | key Hedera requirement | post in Discord Friday night, not Saturday; make `/quote` cheap with a 3-line example |
| Sepolia ENSv2 redeploys | broken resolution | read addresses from docs at start, keep them in config, not code |
| Hashio rate limits | flaky demo | thirdweb RPC fallback; cache mirror node reads |
| Faucet limit 20 USDC / 2h | not enough demo funds | top up the shipper every 2 hours from now; small loads |
| Free hosting sleeps | agent not "always running" | always-on plan |
| Testnet slow during live judging | broken demo | pre-recorded backup clip of each step |
