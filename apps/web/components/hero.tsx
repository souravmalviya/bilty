// Hero band: the headline over a dusk photo of a container truck leaving the port, its container
// mirrored above it as a glowing on-chain record. The band stays dark in both themes.
import Image from 'next/image';
import Link from 'next/link';
import { Pill } from './ui';

export function Hero() {
  return (
    <section className="relative left-1/2 -mt-8 w-screen -translate-x-1/2 overflow-hidden bg-[linear-gradient(180deg,#00183d_0%,#0b1f4b_52%,#272a4e_86%,#1c2038_100%)]">
      <div className="absolute inset-y-0 right-0 w-full lg:w-[60%] lg:[mask-image:linear-gradient(90deg,transparent,black_22%)]">
        <Image
          src="/hero-truck.webp"
          alt="A container truck leaving a port at dusk, its container drawn above it as a glowing on-chain record"
          fill
          priority
          sizes="(min-width: 1024px) 60vw, 100vw"
          className="object-cover object-left"
        />
        <div className="absolute inset-0 bg-[#00183d]/70 lg:hidden" />
      </div>
      <div className="theme-dark relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:py-20">
        <div className="max-w-[40rem]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">
            Agentic freight market &middot; India
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold leading-[1.02] tracking-tight text-white sm:text-5xl lg:text-[3.25rem]">
            The broker is an agent.
            <br />
            <span className="text-saffron">The bilty is a contract.</span>
          </h1>
          <p className="mt-5 max-w-[32rem] text-base leading-relaxed text-white/75">
            Post a container load. Carrier agents found through ENS bid in a short auction, fixed
            rules pick the winner, and the payment waits in a USDC escrow on Hedera until the
            receiver signs on their phone. The broker keeps its fee and pays its own way.
          </p>
          <div className="mt-6 flex max-w-[32rem] flex-wrap gap-2 text-xs">
            <Pill tone="saffron">Hedera escrow + HCS ledger</Pill>
            <Pill tone="info">ENSv2 agent identities</Pill>
            <Pill tone="go">x402 paid quotes</Pill>
            <Pill>ERC-8004 registered</Pill>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href="#post"
              className="focus-ring rounded-xl bg-saffron px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-saffron-2"
            >
              Post a load
            </a>
            <Link
              href="/agents"
              className="focus-ring rounded-xl px-5 py-2.5 text-sm font-medium text-white ring-1 ring-inset ring-white/30 transition-colors hover:bg-white/10"
            >
              Meet the agents
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
