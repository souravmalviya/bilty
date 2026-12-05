// Creates Bilty's three public HCS topics: jobs, ledger and decisions.
// The broker pays for them and holds the submit key, so only the broker can write to them.
// Anyone can read them through the mirror node or HashScan. Topics already in .env are skipped.
import { TopicCreateTransaction } from '@hiero-ledger/sdk';
import { optionalEnv, writeEnv } from './env.js';
import { hashscan, operatorFromEnv } from './hedera.js';

const TOPICS = [
  { envVar: 'HCS_TOPIC_JOBS', memo: 'bilty-jobs' },
  { envVar: 'HCS_TOPIC_LEDGER', memo: 'bilty-ledger' },
  { envVar: 'HCS_TOPIC_DECISIONS', memo: 'bilty-decisions' },
] as const;

async function main(): Promise<void> {
  const broker = operatorFromEnv('BROKER');
  try {
    for (const topic of TOPICS) {
      const existing = optionalEnv(topic.envVar);
      if (existing) {
        console.log(`${topic.memo}: already set to ${existing}, skipped`);
        continue;
      }
      const response = await new TopicCreateTransaction()
        .setTopicMemo(topic.memo)
        .setSubmitKey(broker.key.publicKey)
        .setAdminKey(broker.key.publicKey)
        .execute(broker.client);
      const topicId = (await response.getReceipt(broker.client)).topicId?.toString();
      if (!topicId) throw new Error(`No topic id in the receipt for ${topic.memo}`);
      writeEnv({ [topic.envVar]: topicId });
      console.log(`${topic.memo}: ${topicId}  ${hashscan('topic', topicId)}`);
    }
  } finally {
    broker.client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
