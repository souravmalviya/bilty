// Creates the broker and carrier agent accounts on Hedera testnet, paid by the shipper account.
// Each gets a fresh ECDSA key, an EVM address alias and unlimited token auto-association.
// Keys go straight into .env and are never printed. Roles already in .env are skipped, so reruns are safe.
import { AccountCreateTransaction, Hbar, PrivateKey } from '@hiero-ledger/sdk';
import { optionalEnv, writeEnv } from './env.js';
import { evmAddress, hashscan, operatorFromEnv } from './hedera.js';

const ROLES = [
  // The broker pays for HCS messages and contract calls, so it starts with more HBAR.
  { label: 'broker', prefix: 'BROKER', hbar: 100 },
  { label: 'carrier 1', prefix: 'CARRIER1', hbar: 20 },
  { label: 'carrier 2', prefix: 'CARRIER2', hbar: 20 },
  { label: 'carrier 3', prefix: 'CARRIER3', hbar: 20 },
] as const;

async function main(): Promise<void> {
  const funder = operatorFromEnv('SHIPPER');
  console.log(`Funding from shipper ${funder.accountId.toString()}`);
  try {
    for (const role of ROLES) {
      const existing = optionalEnv(`${role.prefix}_ACCOUNT_ID`);
      if (existing) {
        console.log(`${role.label}: already set to ${existing}, skipped`);
        continue;
      }

      const key = PrivateKey.generateECDSA();
      // Save the key before sending, so a crash after the account exists cannot lose it.
      writeEnv({ [`${role.prefix}_PRIVATE_KEY`]: `0x${key.toStringRaw()}` });

      const transaction = await new AccountCreateTransaction()
        .setECDSAKeyWithAlias(key)
        .setInitialBalance(new Hbar(role.hbar))
        .setMaxAutomaticTokenAssociations(-1)
        .setAccountMemo(`bilty ${role.label}`)
        .freezeWith(funder.client)
        .sign(key);
      const receipt = await (await transaction.execute(funder.client)).getReceipt(funder.client);
      const accountId = receipt.accountId?.toString();
      if (!accountId) throw new Error(`No account id in the receipt for ${role.label}`);

      writeEnv({ [`${role.prefix}_ACCOUNT_ID`]: accountId });
      console.log(
        `${role.label}: ${accountId}  ${evmAddress(key)}  ${role.hbar} HBAR  ${hashscan('account', accountId)}`,
      );
    }

    // The receiver only signs proof of delivery, so it needs an EVM key but no Hedera account.
    if (!optionalEnv('RECEIVER_PRIVATE_KEY')) {
      const key = PrivateKey.generateECDSA();
      writeEnv({ RECEIVER_PRIVATE_KEY: `0x${key.toStringRaw()}` });
      console.log(`receiver: ${evmAddress(key)} (signing key only, no Hedera account)`);
    }
  } finally {
    funder.client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
