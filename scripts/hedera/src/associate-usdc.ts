// Associates Circle testnet USDC with every Bilty account, each paying its own fee.
// The new accounts already have unlimited auto-association, but an explicit association shows up
// on HashScan and lets the broker confirm from the mirror node that a carrier can be paid.
import { ReceiptStatusError, Status, TokenAssociateTransaction } from '@hiero-ledger/sdk';
import { requireEnv } from './env.js';
import { hashscan, mirrorGet, operatorFromEnv } from './hedera.js';

const ACCOUNTS = ['SHIPPER', 'BROKER', 'CARRIER1', 'CARRIER2', 'CARRIER3'] as const;

async function main(): Promise<void> {
  const usdc = requireEnv('USDC_TOKEN_ID');
  for (const prefix of ACCOUNTS) {
    const { client, accountId } = operatorFromEnv(prefix);
    const id = accountId.toString();
    try {
      const relation = await mirrorGet<{ tokens: unknown[] }>(
        `/api/v1/accounts/${id}/tokens?token.id=${usdc}`,
      );
      if (relation && relation.tokens.length > 0) {
        console.log(`${prefix.toLowerCase()} ${id}: USDC already associated`);
        continue;
      }
      const response = await new TokenAssociateTransaction()
        .setAccountId(accountId)
        .setTokenIds([usdc])
        .execute(client);
      await response.getReceipt(client);
      const txId = response.transactionId.toString();
      console.log(
        `${prefix.toLowerCase()} ${id}: USDC associated  ${hashscan('transaction', txId)}`,
      );
    } catch (error) {
      if (
        error instanceof ReceiptStatusError &&
        error.status === Status.TokenAlreadyAssociatedToAccount
      ) {
        console.log(`${prefix.toLowerCase()} ${id}: USDC already associated`);
        continue;
      }
      throw error;
    } finally {
      client.close();
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
