// Hedera plumbing for the broker: publishing to the three HCS topics, reading the mirror node,
// and metering the gas the broker pays so it can be written to the ledger as a real cost.
import { AccountId, Client, PrivateKey, TopicMessageSubmitTransaction } from '@hiero-ledger/sdk';
import { encodeHcs, toMirrorTxId, type HcsMessage } from '@bilty/shared';
import { config, toRawKey } from './config.js';

export type TopicName = 'jobs' | 'ledger' | 'decisions';

export interface Published {
  topic: string;
  sequence: number | null;
  txId: string;
}

const client = Client.forTestnet().setOperator(
  AccountId.fromString(config.BROKER_ACCOUNT_ID),
  PrivateKey.fromStringECDSA(toRawKey(config.BROKER_PRIVATE_KEY).slice(2)),
);

const topics: Record<TopicName, string | undefined> = {
  jobs: config.HCS_TOPIC_JOBS,
  ledger: config.HCS_TOPIC_LEDGER,
  decisions: config.HCS_TOPIC_DECISIONS,
};

export function topicId(name: TopicName): string | undefined {
  return topics[name];
}

/** Publishes one message. Returns null when the topic is not configured or the submit fails. */
export async function publish(name: TopicName, message: HcsMessage): Promise<Published | null> {
  const topic = topics[name];
  if (!topic) return null;
  try {
    const response = await new TopicMessageSubmitTransaction()
      .setTopicId(topic)
      .setMessage(encodeHcs(message))
      .execute(client);
    const receipt = await response.getReceipt(client);
    const txId = response.transactionId.toString();
    gasMeter.trackSdk(txId, name === 'ledger');
    return { topic, sequence: receipt.topicSequenceNumber?.toNumber() ?? null, txId };
  } catch (error) {
    console.error(`[hcs] ${name} ${message.t} failed:`, (error as Error).message);
    return null;
  }
}

export async function mirrorGet<T>(path: string): Promise<T | null> {
  // The public mirror node answers 503 now and then; retry server errors briefly before failing.
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${config.MIRROR_NODE_URL}${path}`, {
      signal: AbortSignal.timeout(15_000),
    }).catch((error: Error) => {
      if (attempt >= 2) throw error;
      return null;
    });
    if (response?.status === 404) return null;
    if (response?.ok) return (await response.json()) as T;
    if (attempt >= 2) throw new Error(`Mirror node ${response?.status ?? 'timeout'} for ${path}`);
    await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
  }
}

interface MirrorTx {
  transactions?: { charged_tx_fee: number; consensus_timestamp: string }[];
}

/**
 * Collects the broker's transactions and resolves what each one cost from the mirror node
 * (`charged_tx_fee`, in tinybars). The total is written as one batched COST line, because
 * writing a line per transaction would itself create another transaction to record.
 */
class GasMeter {
  private pending: { kind: 'sdk' | 'evm'; id: string; tries: number; ledgerWrite: boolean }[] = [];
  private settledTinybars = 0n;
  private settledCount = 0;
  /** Settled transactions that were not ledger writes. A batch is only written when this is > 0, */
  /** otherwise recording the fee of a ledger write would create another write, forever. */
  private settledOther = 0;
  private lastTx: string | null = null;

  trackSdk(txId: string, ledgerWrite = false): void {
    this.pending.push({ kind: 'sdk', id: txId, tries: 0, ledgerWrite });
  }

  trackEvm(hash: string): void {
    this.pending.push({ kind: 'evm', id: hash, tries: 0, ledgerWrite: false });
  }

  /** Looks up fees for pending transactions; returns the total resolved since the last take(). */
  async resolve(): Promise<void> {
    const still: typeof this.pending = [];
    for (const item of this.pending) {
      try {
        const fee = await this.feeOf(item.kind, item.id);
        if (fee === null) {
          if (++item.tries < 20) still.push(item);
          continue;
        }
        this.settledTinybars += fee;
        this.settledCount += 1;
        if (!item.ledgerWrite) this.settledOther += 1;
        this.lastTx = item.kind === 'sdk' ? toMirrorTxId(item.id) : item.id;
      } catch {
        if (++item.tries < 20) still.push(item);
      }
    }
    this.pending = still;
  }

  /** Returns the batch to record, or null while it holds only ledger-write fees. */
  take(): { tinybars: bigint; count: number; lastTx: string | null } | null {
    if (this.settledOther === 0 || this.settledTinybars === 0n) return null;
    const result = {
      tinybars: this.settledTinybars,
      count: this.settledCount,
      lastTx: this.lastTx,
    };
    this.settledTinybars = 0n;
    this.settledCount = 0;
    this.settledOther = 0;
    return result;
  }

  private async feeOf(kind: 'sdk' | 'evm', id: string): Promise<bigint | null> {
    if (kind === 'sdk') {
      const data = await mirrorGet<MirrorTx>(`/api/v1/transactions/${toMirrorTxId(id)}`);
      const fee = data?.transactions?.[0]?.charged_tx_fee;
      return fee === undefined ? null : BigInt(fee);
    }
    const result = await mirrorGet<{ timestamp?: string }>(`/api/v1/contracts/results/${id}`);
    if (!result?.timestamp) return null;
    const data = await mirrorGet<MirrorTx>(`/api/v1/transactions?timestamp=${result.timestamp}`);
    const fee = data?.transactions?.[0]?.charged_tx_fee;
    return fee === undefined ? null : BigInt(fee);
  }
}

export const gasMeter = new GasMeter();

export interface AccountBalances {
  tinybars: bigint;
  usdc: bigint;
}

/** HBAR and USDC balance of an account, from the mirror node. */
export async function balancesOf(accountId: string): Promise<AccountBalances> {
  const data = await mirrorGet<{
    balance?: { balance: number; tokens: { token_id: string; balance: number }[] };
  }>(`/api/v1/accounts/${accountId}`);
  const usdc = data?.balance?.tokens.find((t) => t.token_id === config.USDC_TOKEN_ID)?.balance ?? 0;
  return { tinybars: BigInt(data?.balance?.balance ?? 0), usdc: BigInt(usdc) };
}

/** Current HBAR to US cents rate from the mirror node. */
export async function hbarRate(): Promise<{ centEquivalent: number; hbarEquivalent: number }> {
  const data = await mirrorGet<{
    current_rate?: { cent_equivalent: number; hbar_equivalent: number };
  }>('/api/v1/network/exchangerate');
  return {
    centEquivalent: data?.current_rate?.cent_equivalent ?? 10,
    hbarEquivalent: data?.current_rate?.hbar_equivalent ?? 1,
  };
}

/** True when the account (Hedera id or EVM address) can receive USDC. */
export async function canReceiveUsdc(account: string): Promise<boolean> {
  const tokens = await mirrorGet<{ tokens: unknown[] }>(
    `/api/v1/accounts/${account}/tokens?token.id=${config.USDC_TOKEN_ID}`,
  );
  if (tokens && tokens.tokens.length > 0) return true;
  const info = await mirrorGet<{ max_automatic_token_associations?: number }>(
    `/api/v1/accounts/${account}`,
  );
  return info?.max_automatic_token_associations === -1;
}

/** Hedera account id (0.0.x) for an EVM address, if the account exists. */
export async function accountIdOf(evmAddress: string): Promise<string | null> {
  const info = await mirrorGet<{ account?: string }>(`/api/v1/accounts/${evmAddress}`);
  return info?.account ?? null;
}
