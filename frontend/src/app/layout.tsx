import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OptionLens — Options Strategy Analyser',
  description:
    'Upload index option chains, build multi-leg strategies, and inspect Black-Scholes Greeks, IV, and exact expiry payoffs.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
