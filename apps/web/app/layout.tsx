import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Geist, Geist_Mono } from 'next/font/google';
import { Footer, TopBar } from '@/components/shell';
import './globals.css';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display-family',
  weight: ['500', '700', '800'],
});
const sans = Geist({ subsets: ['latin'], variable: '--font-sans-family' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono-family' });

export const metadata: Metadata = {
  title: 'Bilty',
  description:
    "AI agents that broker India's container trucking: auctions among carrier agents found through ENS, USDC escrow on Hedera, and a public ledger.",
};

export const viewport: Viewport = { themeColor: '#0a0c0f' };

// Applies the saved theme before first paint, so the page does not flash dark. A ?theme=light or
// ?theme=dark link sets and saves the choice (handy for sharing or recording a demo).
const THEME_SCRIPT = `try{var q=new URLSearchParams(location.search).get('theme');if(q==='light'||q==='dark')localStorage.setItem('bilty-theme',q);if(localStorage.getItem('bilty-theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <TopBar />
        <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
