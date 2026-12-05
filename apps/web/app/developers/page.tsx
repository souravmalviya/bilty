// For other agents and teams: how to discover the broker and pay it per call over x402.
import { Card, ExtLink, Eyebrow, Pill } from '@/components/ui';

export const metadata = { title: 'For agents | Bilty' };

const BROKER = process.env.NEXT_PUBLIC_BROKER_URL ?? 'http://localhost:4000';
const PARENT = process.env.NEXT_PUBLIC_ENS_PARENT ?? 'bilty.eth';

function Code({ children }: { children: string }) {
  return (
    <pre className="num overflow-x-auto rounded-xl bg-panel-2 p-4 text-[12.5px] leading-relaxed text-muted ring-1 ring-line">
      <code>{children}</code>
    </pre>
  );
}

export default function DevelopersPage() {
  const client = `import { x402Client } from '@x402/core/client';
import { wrapFetchWithPayment } from '@x402/fetch';
import { createClientHederaSigner, PrivateKey } from '@x402/hedera';
import { ExactHederaScheme } from '@x402/hedera/exact/client';

const signer = createClientHederaSigner('0.0.YOUR_ACCOUNT', PrivateKey.fromStringECDSA(KEY), {
  network: 'hedera:testnet',
});
const pay = wrapFetchWithPayment(fetch, new x402Client().register('hedera:testnet', new ExactHederaScheme(signer)));

const quote = await (await pay('${BROKER}/quote?from=JNPT&to=BHIWANDI&size=40ft')).json();`;

  return (
    <div className="space-y-8">
      <div>
        <Eyebrow>For agents and other teams</Eyebrow>
        <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight">
          Buy a freight quote over x402
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          The Bilty broker sells lane rate estimates for Indian container trucking. Pay per call on
          Hedera testnet through the Blocky402 facilitator. Every payment shows up on the
          broker&apos;s public ledger as revenue from your account.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill tone="saffron">hedera:testnet</Pill>
          <Pill tone="go">x402 exact scheme</Pill>
          <Pill>listed in the Blocky402 bazaar</Pill>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <Eyebrow>1. Discover</Eyebrow>
          <ul className="space-y-2 text-sm">
            <li>
              ENS: <span className="num text-text">broker.{PARENT}</span> (records: agent-endpoint,
              payment-preference)
            </li>
            <li>
              <ExtLink href={`${BROKER}/.well-known/agent-card.json`}>A2A agent card</ExtLink>
            </li>
            <li>
              <ExtLink href={`${BROKER}/.well-known/agent-registration.json`}>
                ERC-8004 registration file
              </ExtLink>
            </li>
          </ul>
        </Card>
        <Card className="space-y-3 p-5">
          <Eyebrow>2. See the price</Eyebrow>
          <p className="text-sm text-muted">
            An unpaid call returns HTTP 402 with the payment requirements:
          </p>
          <Code>{`curl -i "${BROKER}/quote?from=JNPT&to=BHIWANDI&size=40ft"`}</Code>
        </Card>
      </div>

      <Card className="space-y-3 p-5">
        <Eyebrow>3. Pay and call (TypeScript)</Eyebrow>
        <Code>{client}</Code>
        <p className="text-xs text-faint">
          Lanes: JNPT to BHIWANDI or CHAKAN, CHENNAI to SRIPERUMBUDUR, MUNDRA to AHMEDABAD. Sizes:
          20ft, 40ft.
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <Eyebrow>4. Book a load (free)</Eyebrow>
        <Code>{`curl -X POST ${BROKER}/loads -H 'content-type: application/json' \\
  -d '{"text":"40ft from JNPT to Bhiwandi, max 6 USDC"}'`}</Code>
        <p className="text-sm text-muted">
          The broker runs an auction among its ENS-registered carriers and creates a USDC escrow job
          on Hedera. Follow it live at <span className="num">/events</span> (Server-Sent Events) or
          on this dashboard.
        </p>
      </Card>
    </div>
  );
}
