# AI usage

ETHGlobal asks every project to say which parts were built with AI help. This file is updated with every step of the build.

## Tools

- **Claude Code** (Anthropic), model Claude Opus 5.5, used inside VS Code as a pair engineer.

## How I work with it

- I wrote the product plan and make the product and design decisions (`specs/DISPATCH_BUILD_PLAN.md`).
- Claude Code drafts code and docs one small step at a time and explains each file. I review every step, run it and commit it myself, so the git history shows how the project was built.
- Claude Code also checked testnet endpoints, contract addresses and package versions live before they were written down, so nothing is guessed.

## AI at runtime (part of the product)

The broker agent will call the Claude API to parse free-text loads and write negotiation messages and award explanations. Its output is validated and never moves money: deterministic code decides. Details are added when that code exists.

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
