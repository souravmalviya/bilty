// The LLM proposes and explains; deterministic code decides. Claude is used for three things:
// turning free text into a load, writing the counter-offer message, and explaining an award.
// Every output is validated (and numbers are checked against the policy result) before use,
// with a template fallback. LLM spend is written to the ledger as an off-chain cost.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import {
  findLane,
  formatUsdc,
  LANES,
  laneLabel,
  parseUsdc,
  type ContainerSize,
  type PolicyResult,
} from '@bilty/shared';
import { config } from './config.js';
import { record } from './ledger.js';

const client = config.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: config.ANTHROPIC_API_KEY })
  : null;

/** List prices in USD micros per million tokens. */
const PRICES: Record<string, { input: bigint; output: bigint }> = {
  'claude-opus-5-5': { input: 4_000_000n, output: 20_000_000n },
  'claude-haiku-5-5': { input: 100_000n, output: 500_000n },
};

/** Hard cap on what a parsed budget may be, whatever the text says. */
const MAX_BUDGET = 20_000_000n;

async function recordUsage(
  purpose: string,
  usage: { input_tokens: number; output_tokens: number },
  jobId?: string,
): Promise<void> {
  const price = PRICES[config.LLM_MODEL] ?? PRICES['claude-opus-5-5']!;
  const cost =
    (BigInt(usage.input_tokens) * price.input + BigInt(usage.output_tokens) * price.output) /
    1_000_000n;
  if (cost <= 0n) return;
  await record({
    type: 'COST',
    kind: 'llm_offchain',
    amount: cost,
    asset: 'USDC',
    counterparty: 'anthropic-api',
    external: false,
    tx: null,
    note: `${purpose}: ${usage.input_tokens} in, ${usage.output_tokens} out tokens (off-chain)`,
    ...(jobId ? { jobId } : {}),
  });
}

/** UI copy rule: no em dashes, whatever the model writes. */
const EM_DASH_PATTERN = new RegExp(`\\s*${String.fromCharCode(0x2014)}\\s*`, 'g');

function clean(text: string): string {
  return text.replace(EM_DASH_PATTERN, ', ').replace(/\s+/g, ' ').trim();
}

async function writeText(
  purpose: string,
  system: string,
  prompt: string,
  jobId?: string,
): Promise<string | null> {
  if (!client) return null;
  try {
    const response = await client.messages.create({
      model: config.LLM_MODEL,
      max_tokens: 1_500,
      system,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: prompt }],
    });
    void recordUsage(purpose, response.usage, jobId);
    if (response.stop_reason === 'refusal') return null;
    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join(' ');
    return text ? clean(text) : null;
  } catch (error) {
    console.error(`[llm] ${purpose} failed:`, (error as Error).message);
    return null;
  }
}

// ---------- Free-text load parsing ----------

const fromCodes = [...new Set(LANES.map((l) => l.from))] as [string, ...string[]];
const toCodes = [...new Set(LANES.map((l) => l.to))] as [string, ...string[]];

const ParsedLoad = z.object({
  understood: z
    .boolean()
    .describe('False if the text does not clearly name one of the known lanes'),
  from: z.enum(fromCodes),
  to: z.enum(toCodes),
  size: z.enum(['20ft', '40ft']),
  maxBudgetUsdc: z
    .string()
    .describe('Most the shipper will pay in total, in USDC, as a decimal string such as "6"'),
  pickupInHours: z.number().nullable(),
  containerNo: z.string().nullable(),
});

/** The same shape as JSON Schema, for Claude structured outputs. */
const PARSED_LOAD_SCHEMA = {
  type: 'object',
  properties: {
    understood: {
      type: 'boolean',
      description: 'False if the text does not clearly name one of the known lanes',
    },
    from: { type: 'string', enum: fromCodes },
    to: { type: 'string', enum: toCodes },
    size: { type: 'string', enum: ['20ft', '40ft'] },
    maxBudgetUsdc: {
      type: 'string',
      description: 'Most the shipper will pay in total, in USDC, as a decimal string such as "6"',
    },
    pickupInHours: { anyOf: [{ type: 'number' }, { type: 'null' }] },
    containerNo: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
  required: ['understood', 'from', 'to', 'size', 'maxBudgetUsdc', 'pickupInHours', 'containerNo'],
  additionalProperties: false,
};

export interface LoadDraft {
  from: string;
  to: string;
  size: ContainerSize;
  maxBudget: bigint;
  pickupInHours: number;
  containerNo?: string;
  parsedBy: 'llm' | 'rules';
}

function validDraft(input: {
  from: string;
  to: string;
  size: ContainerSize;
  budget: string;
  pickupInHours: number | null;
  containerNo: string | null;
}): Omit<LoadDraft, 'parsedBy'> | null {
  if (!findLane(input.from, input.to)) return null;
  let maxBudget: bigint;
  try {
    maxBudget = parseUsdc(input.budget);
  } catch {
    return null;
  }
  if (maxBudget < 500_000n || maxBudget > MAX_BUDGET) return null;
  const hours = Math.min(72, Math.max(1, Math.round(input.pickupInHours ?? 2)));
  const containerNo =
    input.containerNo && /^[A-Z]{4}\d{7}$/.test(input.containerNo) ? input.containerNo : undefined;
  return {
    from: input.from,
    to: input.to,
    size: input.size,
    maxBudget,
    pickupInHours: hours,
    ...(containerNo ? { containerNo } : {}),
  };
}

/** Simple keyword parser, used when the LLM is off or fails. */
function parseWithRules(text: string): LoadDraft | null {
  const lower = text.toLowerCase();
  const lane = LANES.find(
    (l) =>
      (lower.includes(l.from.toLowerCase()) || lower.includes(l.fromName.toLowerCase())) &&
      (lower.includes(l.to.toLowerCase()) || lower.includes(l.toName.toLowerCase().split(',')[0]!)),
  );
  if (!lane) return null;
  const size: ContainerSize = /\b20\s*(ft|foot|feet|')/.test(lower) ? '20ft' : '40ft';
  const budget = /(\d+(?:\.\d{1,6})?)\s*(usdc|usd|\$)/.exec(lower)?.[1] ?? '6';
  const draft = validDraft({
    from: lane.from,
    to: lane.to,
    size,
    budget,
    pickupInHours: null,
    containerNo: /\b[A-Z]{4}\d{7}\b/.exec(text)?.[0] ?? null,
  });
  return draft ? { ...draft, parsedBy: 'rules' } : null;
}

export async function parseLoadText(text: string, useLlm: boolean): Promise<LoadDraft | null> {
  if (!client || !useLlm) return parseWithRules(text);
  try {
    const lanes = LANES.map(
      (l) => `${l.from} -> ${l.to} (${laneLabel(l)}, about ${l.distanceKm} km)`,
    ).join('\n');
    const response = await client.messages.create({
      model: config.LLM_MODEL,
      max_tokens: 2_000,
      system:
        'You convert a shipper message about moving one shipping container in India into a structured load. ' +
        `Known lanes (use these codes exactly):\n${lanes}\n` +
        'If the message does not clearly match one known lane, set understood to false. ' +
        'If no budget is given, use "6". If no container size is given, use 40ft.',
      messages: [{ role: 'user', content: text.slice(0, 1_000) }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: PARSED_LOAD_SCHEMA } },
    });
    void recordUsage('parse load', response.usage);
    if (response.stop_reason === 'refusal') return parseWithRules(text);
    const json = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    const result = ParsedLoad.safeParse(JSON.parse(json));
    const parsed = result.success ? result.data : null;
    if (!parsed || !parsed.understood) return parseWithRules(text);
    const draft = validDraft({
      from: parsed.from,
      to: parsed.to,
      size: parsed.size,
      budget: parsed.maxBudgetUsdc,
      pickupInHours: parsed.pickupInHours,
      containerNo: parsed.containerNo,
    });
    return draft ? { ...draft, parsedBy: 'llm' } : parseWithRules(text);
  } catch (error) {
    console.error('[llm] parse load failed:', (error as Error).message);
    return parseWithRules(text);
  }
}

// ---------- Counter-offer message ----------

export async function counterMessage(
  target: bigint,
  lane: string,
  useLlm: boolean,
  jobId: string,
): Promise<{ text: string; writtenBy: 'llm' | 'template' }> {
  const price = formatUsdc(target);
  const template = `Bilty broker here. Other carriers are lower on ${lane}. Can you do ${price} USDC? If yes, reply within the window and the load can be yours.`;
  if (!useLlm) return { text: template, writtenBy: 'template' };
  const text = await writeText(
    'counter message',
    'You are a polite, brief freight broker in India writing to truck operators. Plain English, no emojis, no em dashes.',
    `Write one or two short sentences asking a carrier to match a price of exactly ${price} USDC for a container on ${lane}. Mention the number exactly as "${price} USDC".`,
    jobId,
  );
  if (text && text.includes(`${price} USDC`) && text.length <= 300)
    return { text, writtenBy: 'llm' };
  return { text: template, writtenBy: 'template' };
}

// ---------- Award explanation ----------

function templateExplanation(result: PolicyResult): string {
  const winner = result.winner;
  if (!winner) {
    const reason = result.reasons.at(-1);
    return `No award. ${reason?.detail ?? ''}`.trim();
  }
  const best = result.ranking[0];
  const parts = [
    `${winner.carrierName} wins at ${formatUsdc(winner.price)} USDC plus a ${formatUsdc(winner.fee)} USDC broker fee (total ${formatUsdc(winner.total)} USDC).`,
    best
      ? `It had the best weighted score (${best.score} of 10000): price ${best.priceScore}, ETA ${best.etaScore}, reputation ${best.reputationScore}.`
      : '',
    result.decision === 'needs_approval'
      ? 'The total is above the approval threshold, so the shipper must approve.'
      : '',
  ];
  return parts.filter(Boolean).join(' ');
}

export async function explainDecision(
  result: PolicyResult,
  useLlm: boolean,
  jobId: string,
): Promise<{ text: string; writtenBy: 'llm' | 'template' }> {
  const template = templateExplanation(result);
  if (!useLlm || !result.winner) return { text: template, writtenBy: 'template' };

  const allowed = new Set<string>();
  for (const s of result.ranking) allowed.add(formatUsdc(s.bid.price));
  allowed.add(formatUsdc(result.winner.fee));
  allowed.add(formatUsdc(result.winner.total));
  const facts = {
    decision: result.decision,
    winner: result.winner.carrierName,
    price: formatUsdc(result.winner.price),
    fee: formatUsdc(result.winner.fee),
    total: formatUsdc(result.winner.total),
    ranking: result.ranking.map((s) => ({
      carrier: s.bid.carrierName,
      price: formatUsdc(s.bid.price),
      etaMinutes: s.bid.etaMinutes,
      score: s.score,
      reputation: s.reputationScore,
    })),
    reasons: result.reasons.map((r) => `${r.rule} ${r.code}: ${r.detail}`),
  };
  const text = await writeText(
    'award explanation',
    'You explain a freight auction result to a shipper in two or three plain sentences. The decision was already made by fixed rules; you only explain it. Use only the facts given. Write USDC amounts exactly as given. No em dashes.',
    JSON.stringify(facts),
    jobId,
  );
  if (!text || text.length > 600 || !text.includes(result.winner.carrierName)) {
    return { text: template, writtenBy: 'template' };
  }
  // Every USDC amount in the text must be one of the real amounts.
  const amounts = text.match(/\d+\.\d{2,6}/g) ?? [];
  if (amounts.some((a) => !allowed.has(a))) return { text: template, writtenBy: 'template' };
  return { text, writtenBy: 'llm' };
}

export const llmEnabled = Boolean(client);
