# Decisions

> Phase 0 research, written Thu Dec 3 2026 between 3pm and 5pm IST, BEFORE hacking started (10:30pm IST).
> Planning only: no project code was written before the start. AI-assisted (Claude Code did the research and drafted this file). See AI_USAGE.md.
> "Verified" = checked against the live chain or a live endpoint on Dec 3. "Docs" = read from official docs only, not yet tested.

## Decision summary

| # | Question | Decision | Status |
|---|---|---|---|
| 1 | Can a Hedera EVM contract hold and pay out HTS USDC? | Yes. Solidity escrow on Hedera EVM. No scheduled-transaction fallback. | Docs + token verified. Test association in Phase 1. |
| 2 | x402 providers on hedera:testnet | Facilitator: Blocky402 testnet. No third-party inference/data provider exists yet; buy from another team (Discord). | Verified (facilitator + bazaar listing) |
| 3 | SaucerSwap on testnet for treasury swap | Contracts live, but NO USDC/WHBAR pool. Decide path in Phase 4 (see Open decisions). | Verified on-chain |
| 4 | HCS-14 or ERC-8004 | ERC-8004 IdentityRegistry on Hedera testnet. | Verified on mirror node |
| 5 | List subnames under an ENSv2 parent | No official API. Read `LabelRegistered` events from our own UserRegistry (found live via ETHRegistry). | Docs |
| 6 | Hedera Agent Accounts (on-chain spend limits) | Not available (public testnet Q1 2027). Enforce limits in our policy engine and treasury rules. | News sources |
| 7 | Hedera key type | ECDSA secp256k1 WITH an EVM address alias for every account (not a long-zero `0x000...` address). | Required by ENSIP-28, EIP-712/ecrecover, EVM calls, x402 client examples |
| 8 | Broker HTTP framework | Express (official `@x402/express` middleware; no Fastify example exists). | Docs |
| 9 | Hedera SDK package | `@hiero-ledger/sdk` (Hedera docs: new releases ship under this name). | npm verified |
| 10 | Package manager | npm workspaces (pnpm not installed; Node 24.14, npm 11.12 present). | Local check |
| 11 | Which accounts to use | Fresh accounts for broker and carriers. Reuse `0.0.10455772` (pre-existing) only as demo shipper and funder. | Verified on mirror node, see "Accounts" |
| 12 | Project name | Bilty: the Indian trucking word for the lorry receipt every truckload moves on. Repo github.com/souravmalviya/bilty, ENS root `bilty.eth`. DISPATCH_BUILD_PLAN.md keeps its original working title "Dispatch". | Decided Dec 3 |

## Q1. HTS USDC inside a contract

- Testnet USDC: token `0.0.429274`, EVM address `0x0000000000000000000000000000000000068cda`, 6 decimals, symbol USDC, treasury `0.0.5176`. `kyc_key` null, `freeze_default` false. **Verified** on mirror node.
- A contract must be associated with the token before it can receive it ("The transfer will fail if you transfer a token to a smart contract that was not associated with it first or does not have an open auto-association slot").
- Self-association options (docs): `IHRC719(usdc).associate()` called by the contract (HIP-719, the path the security docs point to), or `IHederaTokenService(0x167).associateToken(address(this), usdc)`. Security model v2 requires `msg.sender` to be the entity modified, which holds for self-association.
- Pay out: `IERC20(usdc).transfer(to, amount)`. Recipient must be associated with USDC.
- Pull in: shipper calls `approve(escrow, amount)` on the USDC EVM address, escrow calls `transferFrom(shipper, escrow, amount)` ("exactly the same as" ERC-20 per docs).
- Not yet confirmed: association from inside the constructor; setting auto-association slots via a Hardhat deploy through the relay. Plan: expose `associateUsdc()` on the contract and test both on testnet in Phase 1 step 5.
- Gotcha: the relay uses weibars (18 decimals) for `value` and gas price, but inside the EVM `msg.value` is tinybars (8 decimals). We never send HBAR value to the escrow, so this should not bite, but keep it in mind.

## Q2. x402 on hedera:testnet

- Facilitator `https://api.testnet.blocky402.com`. **Verified** `/supported`: x402Version 2, scheme `exact`, network `hedera:testnet`, feePayer `0.0.7162784`, extensions `["bazaar"]`. No API key. Rate limit 100 req/min per IP (docs).
- Other facilitators listed by Hedera docs: `https://x402.org/facilitator`, Launa `https://testnet.facilitator.launa.dev`.
- Packages (npm, all `2.33.0`, published Dec 1 2026): `@x402/core`, `@x402/express`, `@x402/fetch`, `@x402/hedera`, `@x402/extensions`.
  - Server: `paymentMiddleware` (`@x402/express`) + `x402ResourceServer`, `HTTPFacilitatorClient` (`@x402/core/server`) + `ExactHederaScheme` (`@x402/hedera/exact/server`).
  - Client: `wrapFetchWithPayment` (`@x402/fetch`) + `x402Client` (`@x402/core/client`) + `createClientHederaSigner` (`@x402/hedera`) + `ExactHederaScheme` (`@x402/hedera/exact/client`). Client has spend controls; HBAR must be opted in explicitly; default cap $1 per payment.
- Assets: Hedera exact-scheme docs say "Native HBAR (entity ID 0.0.0) or any HTS fungible token (by entity ID)". HTS amounts are in smallest units. The payer must be associated with the token. Not yet confirmed that Blocky402 testnet settles USDC `0.0.429274`: test in Phase 4, fall back to HBAR pricing if not.
- `cryptoTransfer` (default) = payer signs a partially signed TransferTransaction, facilitator pays the fee. `transferExecutor` is experimental and the npm client cannot build it. We use `cryptoTransfer`.
- Bazaar discovery **verified**: `/discovery/resources` lists 2 services on hedera:testnet, both demos ("Test Haiku Shop": `/api/fortune` 0.1 HBAR, `/api/haiku` 0.2 HBAR). No inference or data provider. We should list `/quote` there (discoverability extra points).
- Consequence for "pays for its own inputs": buy from another team's x402 service (ask in Discord early). Fallback: a demo service, documented honestly as such.

## Q3. SaucerSwap on testnet

- Testnet contracts (IDs from SaucerSwap docs, EVM addresses **verified** on mirror node):

| Contract | Hedera ID | EVM address |
|---|---|---|
| V1 RouterV3 | 0.0.19264 | 0x0000000000000000000000000000000000004b40 |
| V1 Factory | 0.0.9959 | 0x00000000000000000000000000000000000026e7 |
| V2 SwapRouter | 0.0.1414040 | 0x0000000000000000000000000000000000159398 |
| V2 Factory | 0.0.1197038 | 0x00000000000000000000000000000000001243ee |
| V2 QuoterV2 | 0.0.1390002 | 0x00000000000000000000000000000000001535b2 |
| WhbarHelper | 0.0.5286055 | 0x000000000000000000000000000000000050a8a7 |

- Tokens: WHBAR token `0.0.15058` (contract `0.0.15057`), testnet SAUCE `0.0.1183558`.
- Pools, **verified** by calling the factories: USDC/WHBAR on V1 = none; on V2 at fee 500/1500/3000/10000 = none. SAUCE/WHBAR on V1 exists at `0xfe7cc3ceb7b1128bfc3889184e2d5561bf74bfb3` (liquidity not checked).

## Q4. Agent identity registry

- ERC-8004 IdentityRegistry on Hedera testnet: `0x8004A818BFB912233c491871b3d84c89A494BD9e` (contract `0.0.7919997`). **Verified** live.
- ReputationRegistry: `0x8004B663056A597Dffe9eCcC1965A193B7388713` (README only). No ValidationRegistry deployed anywhere. Same two addresses on Ethereum Sepolia.
- `register(string agentURI)` or `register(string agentURI, MetadataEntry[] metadata)`, returns `agentId`. `agentWallet` is set to the caller.
- agentURI must resolve to JSON with: `type` = `https://eips.ethereum.org/EIPS/eip-8004#registration-v1`, `name`, `description`, `image`, `services` [{name, endpoint, version?}], `x402Support`, `active`, `registrations` [{agentId, agentRegistry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e"}], optional `supportedTrust`.
- HCS-14: no usable SDK path found. Skipped.

## Q5. ENSv2 on Sepolia

- ENSv2 is live on Sepolia. On mainnet, v2 contracts are deployed but resolution still runs through ENSv1 until launch, so mainnet is out of scope.
- Sepolia addresses (docs.ens.domains/learn/deployments, contracts-v2 commit 07e55a0, not yet checked on-chain; Sepolia contracts may be redeployed, so re-read the page at start):

| Contract | Address |
|---|---|
| RootRegistry | 0xb458d6a3a77919449d03e7a6903c26827c1ec43f |
| ETHRegistry | 0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4 |
| ETHRegistrar | 0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3 |
| VerifiableFactory | 0xda70306c98e97ece36f997a21368e53298572991 |
| UserRegistryImpl | 0x9bd8a88719068d09ecee662f36c0e3856708366a |
| PermissionedResolverImpl | 0x115eb53f0c60696633855f90b138178fb40b2b2c |
| PublicResolverV2 | 0xdc4a563d00f5c3012b699794eb9e13a561be386f |
| UniversalResolverV2 | 0x24e1d8e068620b647ca097f961a61055f4f42d72 |
| UpgradableUniversalResolverProxy | 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe |
| UniversalHelper | 0xd453e5bdb62cc3bea84341b1e306319c8ffd7dfe |
| MockUSDC | 0x240b0316df57887dbbe58b586508b19e633a14aa |

- Register a .eth: app https://sepolia.app.ens.domains (explorer https://sepolia.explorer.ens.domains). `makeCommitment` then `commit`, wait at least 60s, `getRegisterPrice`, approve ERC-20, `register(label, owner, secret, subregistry, resolver, duration, paymentToken, referrer)`. $8/yr for 5+ chars, paid in ERC-20 (Sepolia: likely MockUSDC/MockDAI, check in app).
- Owned subnames: `VerifiableFactory.deployProxy(address implementation, uint256 salt, bytes data)` deploys a UserRegistry proxy; `initialize((address account, uint256 roleBitmap)[] grants)`. Attach with `setSubregistry()` on the parent's registry. Then `register(label, owner, registry, resolver, roleBitmap, expiry)` per subname. Prune with `unregister(id)` (needs ROLE_UNREGISTER = 1<<12) or let it expire; expired names stop resolving.
- Registry roles: REGISTRAR 1<<0, REGISTER_RESERVED 1<<4, SET_PARENT 1<<8, UNREGISTER 1<<12, RENEW 1<<16, SET_SUBREGISTRY 1<<20, SET_RESOLVER 1<<24, CAN_TRANSFER_ADMIN (1<<28)<<128, SET_URI 1<<36, UPGRADE 1<<124. Admin of role R is R<<128.
- PermissionedResolver: deploy via the same factory, `initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)`. Roles: SET_ADDRESS 1<<0, SET_TEXT 1<<4, SET_CONTENTHASH 1<<8, SET_ABI 1<<12, SET_INTERFACE 1<<16, SET_NAME 1<<20, SET_DATA 1<<24, LINK 1<<28, CAN_NAME 1<<120, UPGRADE 1<<124.
  - Setters take the DNS-encoded name: `setText(bytes name, string key, string value)`, `setAddress(bytes name, uint256 coinType, bytes addr)`, `setData(bytes name, string key, bytes value)`. Reads only through `resolve(name, data)` (Universal Resolver).
  - ENSIP-24 data records are supported (ROLE_SET_DATA), which ENSIP-28 and ENSIP-31 need.
  - Per-key delegation: `grantSetterRoles(setterCalldata, account)` where the calldata is e.g. `setText('0x', 'reputation', '')`; other keys revert with `EACUnauthorizedAccountRoles`. Plain `grantRoles()` reverts on resolvers.
  - A key-scoped grant applies to every name on that resolver. So each carrier gets its own resolver instance, then the broker gets only the `reputation` (and `status`) key on it.
- Enumeration: Sepolia subgraph covers ENSv1 only. No ENSNode or official list API. We read `LabelRegistered` events from our UserRegistry with viem `getLogs`, and drop names that are expired or unregistered.
- viem: docs say built-in `getEnsText`/`getEnsAddress` work unchanged through the Universal Resolver. Untested on Sepolia v2: pass `universalResolverAddress` explicitly and test both UR addresses in Phase 3.

## ENSIP record formats (all Draft)

| ENSIP | Key | Value | Our value |
|---|---|---|---|
| 25 | `agent-registration[<ERC-7930 registry>][<agentId>]` | any non-empty, use `"1"` | registry part for ERC-8004 on Hedera testnet (chain 296 = 0x0128): `0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e` (derived) |
| 26 | `agent-context` | free text/markdown entry point | short description of the agent |
| 26 | `agent-endpoint[a2a]`, `agent-endpoint[mcp]`, `agent-endpoint[web]` | URL | broker and carrier endpoints |
| 28 | `accounts[296]` (data) | `abi.encode(address...)` | the agent's Hedera EVM address |
| 28 | `accounts[296][0x<lowercase addr>]` (data) | `abi.encode(uint256 expiresAt, bytes sig)` | EIP-712 consent signed by that account |
| 31 | `payment-preference` (data) | concatenated ERC-7930 addresses | USDC on Hedera testnet: `0x00010000020128140000000000000000000000000000000000068cda` (derived) |

ENSIP-28 consent: EIP-712 domain `{name: "ENS Name Owned Accounts", version: "1", chainId: 11155111}` (no verifyingContract), struct `Consent{bytes32 node, uint256 accountChainId, address account, uint256 expiresAt}`, signed by the listed account itself, expiresAt at most 2 years ahead.

## Accounts

Checked Dec 3 2026 on the testnet mirror node. Two accounts already exist from Sourav's earlier project (web3Faregate, Sep 2026). Only the account ids were looked up; no code from that project is used here.

| Account | Key | EVM address | HBAR | USDC | Decision |
|---|---|---|---|---|---|
| 0.0.10455772 | ECDSA_SECP256K1 | 0x7c87ad87cfbbde941092677e9423be31a162fe01 (real alias) | 993.68 | 19.71 (associated, auto-assoc unlimited) | Reuse as demo shipper (internal, never counted as external revenue) and as funder for the new accounts. Disclosed in README. |
| 0.0.10457565 | ECDSA_SECP256K1 | 0x00000000000000000000000000000000009f91dd (long-zero, no alias) | 4.34 | 0.29 | Do not use: no EVM alias, so EIP-712 signatures from its key would not match its EVM address. |

- Broker and carriers 1 to 3 get fresh accounts so the broker's HashScan history covers only the Bilty demo period.
- Fresh accounts: create ECDSA keys in a wallet, then send HBAR to each EVM address (faucet or from 0.0.10455772). That auto-creates a hollow account with an EVM alias and unlimited auto-associations. The first transaction it signs attaches the key.
- Receiver needs only an EVM key (no Hedera account). ENS owner needs a Sepolia wallet with Sepolia ETH.

## Q6. Hedera Agent Accounts

Announced; early access for limited partners since Nov 24 2026; public testnet planned Q1 2027, mainnet Q2 2027. Not usable. Our guardrails live in `packages/shared` policy and treasury rules, and the README says so.

## Tooling (npm versions checked Dec 3 2026)

| Package | Version | Use |
|---|---|---|
| @hiero-ledger/sdk | 2.91.0 | Hedera accounts, HCS, HTS (`@hashgraph/sdk` last released 2.81.0 in Mar 2026) |
| @hashgraph/hedera-agent-kit | 4.2.0 | Optional (see open decisions); EVM tools need an ECDSA operator key |
| @x402/core, express, fetch, hedera, extensions | 2.33.0 | x402 server and client |
| viem | 2.58.8 | Hedera EVM calls via relay, ENS on Sepolia |
| hardhat | 3.24.0 | Escrow contract build, test, deploy |
| next | 16.5.0 | Dashboard |
| @anthropic-ai/sdk | 1.16.0 | LLM layer |
| zod | 4.6.7 | Validation of every LLM output and API input |

- Hedera JSON-RPC relay: `https://testnet.hashio.io/api`, chain id 296. Free but rate limited. Fallback RPC: `https://296.rpc.thirdweb.com`.
- Mirror node: `https://testnet.mirrornode.hedera.com` (50 req/s per IP). Paths to use (confirm in Swagger): `/api/v1/topics/{id}/messages`, `/api/v1/accounts/{id}/tokens`, `/api/v1/contracts/{id}`, `/api/v1/network/exchangerate`.
- Circle faucet (faucet.circle.com): Hedera testnet supported, 20 USDC per 2 hours per address.

## LLM

- Model: `claude-opus-5-5` by default (env `LLM_MODEL`), effort `low` for these short structured tasks. Pricing $4 in / $20 out per million tokens, so about $0.01 per call and about $0.04 per job (4 calls).
- Cheaper option if Sourav chooses: `claude-haiku-5-5` at $0.10 / $0.50 per million tokens (about 40x cheaper).
- Structured outputs: `client.messages.parse()` with `output_config: { format: zodOutputFormat(schema) }` from `@anthropic-ai/sdk/helpers/zod`. `parsed_output` can be null: treat as failure.
- Check `stop_reason` for `refusal` before reading content. On Opus 5.5 enable server-side fallbacks (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`).
- Any LLM failure falls back to template text. The LLM never blocks or changes the money path.
- Claude API is billed to Sourav's card, not the agent's Hedera account, so the ledger records it as an off-chain metered cost (tokens x list price), clearly labelled.

## Open decisions (Sourav to decide)

| # | Decision | Options | Recommendation | When |
|---|---|---|---|---|
| A | Treasury DeFi path | (A) seed small USDC/WHBAR pool on SaucerSwap V1 testnet, broker swaps USDC to HBAR for gas; (B) HBAR to SAUCE on existing pool; (C) cut | A | Phase 4 |
| B | LLM model | claude-opus-5-5 / claude-haiku-5-5 | Your call: Opus for quality, Haiku for lower agent running cost | Phase 2 |
| C | Hosting for always-on agents | Railway / Render paid / Fly.io (free tiers may sleep when idle: verify) | Any always-on plan | Phase 4 |
| D | ENS parent name | DECIDED: `bilty.eth` (available on Sepolia, checked Dec 3) | Register with the ens-owner wallet | Phase 1 step 2 |
| E | Demo job size and INR label | Faucet gives 20 USDC per 2h | Loads of 2 to 6 USDC, INR shown at a clearly labelled demo rate | Phase 2 |
| F | Use Hedera Agent Kit? | Use for treasury or an "ask the broker" chat / skip | Keep money path on `@hiero-ledger/sdk`; Agent Kit only if time | Phase 4 |
