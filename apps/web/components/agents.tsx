'use client';
// Agent profiles. Carrier names, addresses, endpoints and reputation come from ENS on Sepolia,
// read live in the browser. Nothing about the fleet is hard-coded.
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { ENS_PARENT, ensAppUrl, readEnsProfile, type EnsProfile } from '@/lib/ens';
import { accountUrl, shortAddress } from '@/lib/format';
import { useRefreshing } from '@/lib/live';
import type { CarrierInfo } from '@/lib/types';
import { Card, ExtLink, Eyebrow, Identicon, Pill, SectionTitle } from './ui';

function useEns(name: string | undefined): EnsProfile | null {
  const [profile, setProfile] = useState<EnsProfile | null>(null);
  useEffect(() => {
    if (!name) return;
    let alive = true;
    readEnsProfile(name)
      .then((p) => alive && setProfile(p))
      .catch(() => alive && setProfile({ name, address: null, records: {}, resolved: false }));
    return () => {
      alive = false;
    };
  }, [name]);
  return profile;
}

function Records({ profile }: { profile: EnsProfile | null }) {
  if (!profile) return <p className="text-xs text-faint">Reading ENS on Sepolia&hellip;</p>;
  if (!profile.resolved) return <p className="text-xs text-faint">Not resolving on Sepolia yet.</p>;
  return (
    <dl className="space-y-1 text-xs">
      {profile.address && (
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 text-faint">addr</dt>
          <dd className="num truncate">{profile.address}</dd>
        </div>
      )}
      {Object.entries(profile.records).map(([key, value]) => (
        <div key={key} className="flex gap-2">
          <dt className="w-32 shrink-0 text-faint">{key}</dt>
          <dd className="num break-all text-muted">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CarrierCard({ carrier }: { carrier: CarrierInfo }) {
  const live = useEns(carrier.ensName);
  // If the browser cannot resolve through the Universal Resolver, show the records the broker
  // read directly from this carrier's resolver.
  const profile: EnsProfile | null =
    live && !live.resolved && carrier.records
      ? {
          name: carrier.ensName,
          address: carrier.address as `0x${string}`,
          records: carrier.records as EnsProfile['records'],
          resolved: true,
        }
      : live;
  const rep = carrier.reputation;
  const onTime = rep.onTimeBps / 100;
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <Identicon seed={carrier.address} size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{carrier.ensName}</p>
          <p className="text-xs text-muted">{carrier.description}</p>
        </div>
        <Pill tone={carrier.status === 'active' ? 'go' : 'stop'}>{carrier.status}</Pill>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-panel-2 py-2">
          <p className="num text-lg">{rep.jobs}</p>
          <p className="text-[10px] text-faint">jobs</p>
        </div>
        <div className="rounded-lg bg-panel-2 py-2">
          <p className={`num text-lg ${onTime < 60 ? 'text-stop' : 'text-go'}`}>
            {onTime.toFixed(0)}%
          </p>
          <p className="text-[10px] text-faint">on time</p>
        </div>
        <div className="rounded-lg bg-panel-2 py-2">
          <p className="num text-lg">{rep.disputes}</p>
          <p className="text-[10px] text-faint">disputes</p>
        </div>
      </div>
      <div className="mt-4 space-y-1 text-xs text-muted">
        <p>
          Hauls {carrier.sizes.join(' and ')} &middot; USDC{' '}
          {carrier.usdcAssociated ? 'ready' : 'not associated'}
        </p>
        <p className="num">{shortAddress(carrier.address)}</p>
        {carrier.hederaAccountId && (
          <ExtLink href={accountUrl(carrier.hederaAccountId)}>
            Hedera {carrier.hederaAccountId}
          </ExtLink>
        )}
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <div className="mb-2 flex items-center justify-between">
          <Eyebrow>ENS records (live)</Eyebrow>
          <ExtLink href={ensAppUrl(carrier.ensName)} className="text-xs">
            ENS app
          </ExtLink>
        </div>
        <Records profile={profile} />
      </div>
    </Card>
  );
}

export function Agents() {
  const { data } = useRefreshing(api.agents, 30_000);
  const config = useRefreshing(api.config, 300_000).data;
  const brokerUrl = process.env.NEXT_PUBLIC_BROKER_URL ?? 'http://localhost:4000';
  const parentName = config?.ensParent ?? ENS_PARENT;
  const brokerName = config?.broker.ens ?? `broker.${ENS_PARENT}`;
  const broker = useEns(brokerName);
  const parent = useEns(parentName);

  return (
    <div className="space-y-8">
      <div>
        <Eyebrow>Identity and discovery</Eyebrow>
        <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight">The agents</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Every agent has an ENS name on Sepolia. The broker discovers carriers from the{' '}
          <span className="num text-text">carriers.{parentName}</span> fleet subtree, checks each
          bid against the carrier&apos;s ENS address, and may edit only two records on each carrier:
          reputation and status.
        </p>
        {config && (
          <p className="mt-2 text-xs text-faint">
            Directory mode now:{' '}
            <Pill tone={config.directory === 'ens' ? 'go' : 'warn'}>{config.directory}</Pill>
          </p>
        )}
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-12 place-items-center rounded-xl bg-saffron font-display text-xl font-extrabold text-ink">
            B
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-bold">{brokerName}</p>
            <p className="text-sm text-muted">
              Broker agent: runs auctions, applies the policy engine, drives the escrow, sells
              quotes over x402 and pays its own costs.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {config && (
                <ExtLink href={accountUrl(config.broker.accountId)}>
                  Hedera {config.broker.accountId}
                </ExtLink>
              )}
              <ExtLink href={`${brokerUrl}/.well-known/agent-card.json`}>A2A agent card</ExtLink>
              <ExtLink href={`${brokerUrl}/.well-known/agent-registration.json`}>
                ERC-8004 registration
              </ExtLink>
              <ExtLink href={ensAppUrl(brokerName)}>ENS app</ExtLink>
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-4 border-t border-line pt-4 md:grid-cols-2">
          <div>
            <Eyebrow>{brokerName}</Eyebrow>
            <div className="mt-2">
              <Records profile={broker} />
            </div>
          </div>
          <div>
            <Eyebrow>{parentName}</Eyebrow>
            <div className="mt-2">
              <Records profile={parent} />
            </div>
          </div>
        </div>
      </Card>

      <section>
        <SectionTitle eyebrow="Fleet" title={`${data?.carriers.length ?? 0} carrier agents`} />
        <div className="grid gap-4 md:grid-cols-3">
          {(data?.carriers ?? []).map((c) => (
            <CarrierCard key={c.ensName} carrier={c} />
          ))}
        </div>
      </section>
    </div>
  );
}
