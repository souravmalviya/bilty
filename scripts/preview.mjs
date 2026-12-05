// Runs the whole app locally for a UI check, before any testnet setup: carrier agents, broker and
// dashboard, with throwaway keys and a simulated chain (no Hedera or ENS transactions).
// Usage: npm run preview, then open http://localhost:3000. Ctrl+C stops everything.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const key = () => `0x${randomBytes(32).toString('hex')}`;
const isWindows = process.platform === 'win32';

// Every value is set explicitly (empty strings included), so nothing from a real .env leaks in.
const env = {
  ...process.env,
  PREVIEW_MODE: 'true',
  DEMO_MODE: 'true',
  HEDERA_NETWORK: 'testnet',
  BROKER_ACCOUNT_ID: '0.0.0',
  BROKER_PRIVATE_KEY: key(),
  SHIPPER_ACCOUNT_ID: '0.0.0',
  SHIPPER_PRIVATE_KEY: key(),
  RECEIVER_PRIVATE_KEY: key(),
  CARRIER1_PRIVATE_KEY: key(),
  CARRIER2_PRIVATE_KEY: key(),
  CARRIER3_PRIVATE_KEY: key(),
  CARRIER1_ACCOUNT_ID: '',
  CARRIER2_ACCOUNT_ID: '',
  CARRIER3_ACCOUNT_ID: '',
  HCS_TOPIC_JOBS: '',
  HCS_TOPIC_LEDGER: '',
  HCS_TOPIC_DECISIONS: '',
  ESCROW_ADDRESS: '',
  BROKER_AGENT_ID: '',
  DIRECTORY_MODE: 'local',
  X402_PRICE_FEED_URL: '',
  AUCTION_WINDOW_MS: '15000',
  COUNTER_WINDOW_MS: '8000',
  PUBLIC_BROKER_URL: 'http://localhost:4000',
  PUBLIC_CARRIERS_URL: 'http://localhost:4100',
  PUBLIC_WEB_URL: 'http://localhost:3000',
  CARRIERS_DIRECTORY_URL: 'http://localhost:4100/carriers',
  NEXT_PUBLIC_BROKER_URL: 'http://localhost:4000',
};

console.log('Building @bilty/shared...');
const build = spawnSync('npm', ['run', 'build', '--workspace=@bilty/shared'], {
  stdio: 'inherit',
  shell: isWindows,
});
if (build.status !== 0) process.exit(build.status ?? 1);

const services = [
  { name: 'carriers', args: ['run', 'start', '--workspace=@bilty/carriers'], port: '4100' },
  { name: 'broker  ', args: ['run', 'start', '--workspace=@bilty/broker'], port: '4000' },
  { name: 'web     ', args: ['run', 'dev', '--workspace=@bilty/web'], port: '3000' },
];

const children = services.map((service) => {
  const child = spawn('npm', service.args, {
    env: { ...env, PORT: service.port },
    shell: isWindows,
  });
  const print = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) console.log(`[${service.name}] ${line}`);
    }
  };
  child.stdout.on('data', print);
  child.stderr.on('data', print);
  return child;
});

console.log('\nStarting carriers (4100), broker (4000) and dashboard (3000).');
console.log(
  'Open http://localhost:3000 once the dashboard says it is ready. Ctrl+C stops everything.\n',
);

function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (isWindows)
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
