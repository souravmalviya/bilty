# AI usage

ETHGlobal asks every project to say which parts were built with AI help. This file is updated with every step of the build.

## Tools

- **Claude Code** (Anthropic), model Claude Opus 5.5, used inside VS Code as a pair engineer.

## How I work with it

- I wrote the product plan and make the product and design decisions (`specs/DISPATCH_BUILD_PLAN.md`).
- Claude Code drafts code and docs one small step at a time and explains each file. Until Dec 5 I committed every step myself; from Dec 5 (Saturday) I asked Claude Code to commit and push directly, still in small commits, so the git history shows how the project was built.
- Claude Code also checked testnet endpoints, contract addresses, contract interfaces and package versions live before they were written down, so nothing is guessed.

## AI at runtime (part of the product)

The broker agent calls Claude (Claude Haiku 5.5 through OpenRouter by default; the Anthropic API is also supported) to parse free-text loads into a structured load, write the counter-offer message and explain the award. Its output is validated (lane, budget cap, exact prices) and never moves money: deterministic code decides. Every call is recorded as an off-chain cost in the broker's ledger. Code: `apps/broker/src/llm.ts`.

## Files and parts

| File or area                                                                                                                                                  | Written by                      | AI assistance                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `specs/DISPATCH_BUILD_PLAN.md`                                                                                                                                | Sourav                          | Not written by Claude Code                                                                                                   |
| `specs/DECISIONS.md`, `specs/DESIGN.md`, `specs/DEMO_AND_SUBMISSION.md`                                                                                       | Claude Code, reviewed by Sourav | Drafted from the plan and live checks before hacking started. Planning only, no code.                                        |
| Root config: `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.gitattributes`, `.env.example` | Claude Code, reviewed by Sourav | Drafted in Phase 1 step 1                                                                                                    |
| `scripts/check-em-dash.mjs`                                                                                                                                   | Claude Code, reviewed by Sourav | Drafted in Phase 1 step 1                                                                                                    |
| `README.md`, `AI_USAGE.md`, `LICENSE`                                                                                                                         | Claude Code, reviewed by Sourav | Skeletons drafted in Phase 1 step 1, filled in as the build goes                                                             |
| `packages/shared` (types, money helpers, auction scoring, policy engine, tests)                                                                               | Claude Code, reviewed by Sourav | Drafted in Phase 1 step 4 from the rules in `specs/DESIGN.md` sections 3 and 6. Scores in the tests were worked out by hand. |
| `scripts/hedera` (account creation, USDC association, HCS topics)                                                                                             | Claude Code, reviewed by Sourav | Drafted in Phase 1 step 3. SDK methods checked against the installed `@hiero-ledger/sdk` 2.91.0 type definitions.            |
| `packages/contracts` (BiltyEscrow, tests, compile and deploy scripts, CI) | Claude Code, reviewed by Sourav | Drafted on Dec 5 from `specs/DESIGN.md` section 5. Tests run in GitHub Actions. |
| `packages/shared` additions (EIP-712 types, lanes, pricing tiers, ledger maths, HCS format, ENSv2 helpers) | Claude Code, reviewed by Sourav | Drafted on Dec 5. ENSv2 signatures read from ensdomains/contracts-v2 at the deployed commit. |
| `apps/broker` (auction, escrow, HCS, ledger, LLM layer, x402, agent card, ENS discovery, demo script) | Claude Code, reviewed by Sourav | Drafted on Dec 5. x402 and SDK APIs checked against the installed packages. |
| `apps/carriers` (three carrier agents) | Claude Code, reviewed by Sourav | Drafted on Dec 5. |
| `apps/web` (dashboard, live auction, bilty receipt, P&L, agents, POD page) | Claude Code, reviewed by Sourav | Drafted on Dec 5. Design and copy by Claude Code, direction by Sourav. |
| `scripts/ens` (ENSv2 setup, delegation, suspension) | Claude Code, reviewed by Sourav | Drafted on Dec 5. |
| `render.yaml`, `apps/web/vercel.json` | Claude Code, reviewed by Sourav | Deployment config drafted on Dec 5. |
