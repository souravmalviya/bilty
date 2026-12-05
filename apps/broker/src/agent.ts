// How other agents discover the broker: an A2A agent card and an ERC-8004 registration file.
// Both URLs are also published in the broker's ENS records.
import { config } from './config.js';
import { quotePrice } from './x402.js';

const ensName = () => `broker.${config.ENS_PARENT_NAME}`;

export function agentCard() {
  const price = quotePrice();
  return {
    protocolVersion: '0.3.0',
    name: 'Bilty Broker',
    description:
      'AI freight broker for Indian container trucking. Sells lane rate quotes over x402 and books loads: it auctions the load among carrier agents found through ENS and escrows USDC on Hedera.',
    url: config.PUBLIC_BROKER_URL,
    version: '0.1.0',
    provider: { organization: 'Bilty', url: config.PUBLIC_WEB_URL },
    documentationUrl: `${config.PUBLIC_WEB_URL}/docs`,
    capabilities: { streaming: true, pushNotifications: false },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json'],
    skills: [
      {
        id: 'quote',
        name: 'Lane rate quote',
        description: `Rate estimate for a 20ft or 40ft container on a known Indian lane. Paid per call with x402 on hedera:testnet (${price.asset === '0.0.0' ? `${Number(price.amount) / 1e8} HBAR` : `${Number(price.amount) / 1e6} USDC`}).`,
        tags: ['freight', 'quote', 'x402', 'hedera'],
        examples: [`GET ${config.PUBLIC_BROKER_URL}/quote?from=JNPT&to=BHIWANDI&size=40ft`],
      },
      {
        id: 'book',
        name: 'Book a load',
        description:
          'Post a load. The broker runs a short auction among carrier agents listed under its ENS fleet, picks a winner with fixed rules and creates a USDC escrow job on Hedera.',
        tags: ['freight', 'booking', 'escrow'],
        examples: [
          `POST ${config.PUBLIC_BROKER_URL}/loads {"from":"JNPT","to":"BHIWANDI","size":"40ft","maxBudget":"6"}`,
          `POST ${config.PUBLIC_BROKER_URL}/loads {"text":"40ft from JNPT to Bhiwandi, max 6 USDC"}`,
        ],
      },
    ],
    identity: {
      ens: ensName(),
      hederaAccount: config.BROKER_ACCOUNT_ID,
      evmAddress: config.brokerAccount.address,
      erc8004: config.BROKER_AGENT_ID
        ? {
            registry: `eip155:296:${config.ERC8004_IDENTITY_REGISTRY}`,
            agentId: config.BROKER_AGENT_ID,
          }
        : null,
    },
    payment: {
      protocol: 'x402',
      network: 'hedera:testnet',
      facilitator: config.X402_FACILITATOR_URL,
      ...price,
    },
  };
}

/** ERC-8004 registration file (the agentURI registered in the IdentityRegistry on Hedera testnet). */
export function agentRegistration() {
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Bilty Broker',
    description:
      'AI freight broker for Indian container trucking: auctions loads among carrier agents, escrows USDC on Hedera, publishes its ledger on HCS and sells lane quotes over x402.',
    image: `${config.PUBLIC_WEB_URL}/icon.png`,
    services: [
      {
        name: 'A2A',
        endpoint: `${config.PUBLIC_BROKER_URL}/.well-known/agent-card.json`,
        version: '0.3.0',
      },
      { name: 'ENS', endpoint: ensName() },
      { name: 'web', endpoint: config.PUBLIC_WEB_URL },
      { name: 'agentWallet', endpoint: `eip155:296:${config.brokerAccount.address}` },
    ],
    x402Support: true,
    active: true,
    registrations: config.BROKER_AGENT_ID
      ? [
          {
            agentId: Number(config.BROKER_AGENT_ID),
            agentRegistry: `eip155:296:${config.ERC8004_IDENTITY_REGISTRY}`,
          },
        ]
      : [],
    supportedTrust: ['reputation'],
  };
}
