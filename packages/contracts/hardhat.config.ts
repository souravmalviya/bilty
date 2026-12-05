// Hardhat 3 config: compiles BiltyEscrow and runs the TypeScript tests on a local simulated chain.
// Deployment to Hedera testnet is done with viem in scripts/deploy.ts.
import hardhatToolboxViem from '@nomicfoundation/hardhat-toolbox-viem';
import { defineConfig } from 'hardhat/config';

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
    },
  },
});
