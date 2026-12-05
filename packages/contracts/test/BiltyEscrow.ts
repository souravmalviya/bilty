import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { keccak256, toHex, type Address, type Hex } from 'viem';

const { viem, networkHelpers } = await network.create();

const PRICE = 4_200_000n; // 4.20 USDC
const FEE = 210_000n; // 0.21 USDC
const PICKUP_PAY = 1_260_000n; // 30% of the price
const DELIVERY_PAY = 2_940_000n;
const STATUS = {
  Created: 1,
  Funded: 2,
  PickedUp: 3,
  Completed: 4,
  Refunded: 5,
  Disputed: 6,
  Resolved: 7,
};

async function setup() {
  const [, broker, shipper, carrier, receiver, stranger] = await viem.getWalletClients();
  const usdc = await viem.deployContract('MockUSDC');
  const escrow = await viem.deployContract('BiltyEscrow', [usdc.address, broker.account.address]);
  await usdc.write.mint([shipper.account.address, 100_000_000n]);
  const chainId = await (await viem.getPublicClient()).getChainId();
  return { usdc, escrow, broker, shipper, carrier, receiver, stranger, chainId };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function createAndFund(ctx: Ctx, name = 'job-1'): Promise<Hex> {
  const jobId = keccak256(toHex(name));
  const deadline = BigInt(await networkHelpers.time.latest()) + 3_600n;
  await ctx.escrow.write.createJob(
    [
      jobId,
      ctx.shipper.account.address,
      ctx.carrier.account.address,
      ctx.receiver.account.address,
      PRICE,
      FEE,
      deadline,
    ],
    { account: ctx.broker.account },
  );
  await ctx.usdc.write.approve([ctx.escrow.address, PRICE + FEE], { account: ctx.shipper.account });
  await ctx.escrow.write.fund([jobId], { account: ctx.shipper.account });
  return jobId;
}

async function signPod(
  ctx: Ctx,
  signer: Ctx['receiver'],
  jobId: Hex,
  containerNo: string,
  deliveredAt: bigint,
) {
  return signer.signTypedData({
    account: signer.account,
    domain: {
      name: 'BiltyEscrow',
      version: '1',
      chainId: ctx.chainId,
      verifyingContract: ctx.escrow.address,
    },
    types: {
      ProofOfDelivery: [
        { name: 'jobId', type: 'bytes32' },
        { name: 'containerNo', type: 'string' },
        { name: 'deliveredAt', type: 'uint64' },
      ],
    },
    primaryType: 'ProofOfDelivery',
    message: { jobId, containerNo, deliveredAt },
  });
}

const balance = (ctx: Ctx, who: Address) => ctx.usdc.read.balanceOf([who]);

describe('BiltyEscrow', () => {
  it('runs the happy path: fund, 30% at pickup, rest plus fee at signed delivery', async () => {
    const ctx = await setup();
    await ctx.escrow.write.associateUsdc();
    const jobId = await createAndFund(ctx);
    assert.equal(await balance(ctx, ctx.escrow.address), PRICE + FEE);

    await ctx.escrow.write.confirmPickup([jobId], { account: ctx.broker.account });
    assert.equal(await balance(ctx, ctx.carrier.account.address), PICKUP_PAY);

    const deliveredAt = BigInt(await networkHelpers.time.latest());
    const signature = await signPod(ctx, ctx.receiver, jobId, 'MSKU1234565', deliveredAt);
    // Anyone may submit the proof: the receiver's signature is what authorises the payout.
    await ctx.escrow.write.confirmDelivery([jobId, 'MSKU1234565', deliveredAt, signature], {
      account: ctx.stranger.account,
    });

    assert.equal(await balance(ctx, ctx.carrier.account.address), PICKUP_PAY + DELIVERY_PAY);
    assert.equal(await balance(ctx, ctx.broker.account.address), FEE);
    assert.equal(await balance(ctx, ctx.escrow.address), 0n);
    assert.equal((await ctx.escrow.read.getJob([jobId])).status, STATUS.Completed);
  });

  it('refunds the shipper after the pickup deadline, and not before', async () => {
    const ctx = await setup();
    const jobId = await createAndFund(ctx);
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.refund([jobId]),
      ctx.escrow,
      'DeadlineNotPassed',
    );

    await networkHelpers.time.increase(3_601);
    const before = await balance(ctx, ctx.shipper.account.address);
    await ctx.escrow.write.refund([jobId], { account: ctx.stranger.account });
    assert.equal(await balance(ctx, ctx.shipper.account.address), before + PRICE + FEE);
    assert.equal((await ctx.escrow.read.getJob([jobId])).status, STATUS.Refunded);
  });

  it('rejects proof of delivery from the wrong signer or with changed details', async () => {
    const ctx = await setup();
    const jobId = await createAndFund(ctx);
    await ctx.escrow.write.confirmPickup([jobId], { account: ctx.broker.account });
    const deliveredAt = BigInt(await networkHelpers.time.latest());

    const wrongSigner = await signPod(ctx, ctx.stranger, jobId, 'MSKU1234565', deliveredAt);
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.confirmDelivery([jobId, 'MSKU1234565', deliveredAt, wrongSigner]),
      ctx.escrow,
      'BadSignature',
    );

    const genuine = await signPod(ctx, ctx.receiver, jobId, 'MSKU1234565', deliveredAt);
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.confirmDelivery([jobId, 'TCLU0000001', deliveredAt, genuine]),
      ctx.escrow,
      'BadSignature',
    );
  });

  it('pays the pickup tranche only once', async () => {
    const ctx = await setup();
    const jobId = await createAndFund(ctx);
    await ctx.escrow.write.confirmPickup([jobId], { account: ctx.broker.account });
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.confirmPickup([jobId], { account: ctx.broker.account }),
      ctx.escrow,
      'WrongStatus',
    );
    assert.equal(await balance(ctx, ctx.carrier.account.address), PICKUP_PAY);
  });

  it('lets only the broker create jobs and confirm pickup, and only the shipper fund', async () => {
    const ctx = await setup();
    const deadline = BigInt(await networkHelpers.time.latest()) + 3_600n;
    const args = [
      keccak256(toHex('job-x')),
      ctx.shipper.account.address,
      ctx.carrier.account.address,
      ctx.receiver.account.address,
      PRICE,
      FEE,
      deadline,
    ] as const;
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.createJob(args, { account: ctx.stranger.account }),
      ctx.escrow,
      'NotBroker',
    );
    await ctx.escrow.write.createJob(args, { account: ctx.broker.account });
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.fund([args[0]], { account: ctx.stranger.account }),
      ctx.escrow,
      'NotShipper',
    );
    const jobId = await createAndFund(ctx, 'job-y');
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.confirmPickup([jobId], { account: ctx.carrier.account }),
      ctx.escrow,
      'NotBroker',
    );
  });

  it('freezes payouts on dispute and lets the broker split only what the carrier is still owed', async () => {
    const ctx = await setup();
    const jobId = await createAndFund(ctx);
    await ctx.escrow.write.confirmPickup([jobId], { account: ctx.broker.account });
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.flagDispute([jobId], { account: ctx.stranger.account }),
      ctx.escrow,
      'NotParty',
    );
    await ctx.escrow.write.flagDispute([jobId], { account: ctx.carrier.account });

    const deliveredAt = BigInt(await networkHelpers.time.latest());
    const signature = await signPod(ctx, ctx.receiver, jobId, 'MSKU1234565', deliveredAt);
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.confirmDelivery([jobId, 'MSKU1234565', deliveredAt, signature]),
      ctx.escrow,
      'WrongStatus',
    );
    await viem.assertions.revertWithCustomError(
      ctx.escrow.write.resolveDispute([jobId, DELIVERY_PAY + 1n], { account: ctx.broker.account }),
      ctx.escrow,
      'InvalidSplit',
    );

    const shipperBefore = await balance(ctx, ctx.shipper.account.address);
    await ctx.escrow.write.resolveDispute([jobId, 1_000_000n], { account: ctx.broker.account });
    assert.equal(await balance(ctx, ctx.carrier.account.address), PICKUP_PAY + 1_000_000n);
    assert.equal(
      await balance(ctx, ctx.shipper.account.address),
      shipperBefore + DELIVERY_PAY - 1_000_000n + FEE,
    );
    assert.equal(await balance(ctx, ctx.broker.account.address), 0n);
    assert.equal(await balance(ctx, ctx.escrow.address), 0n);
  });
});
