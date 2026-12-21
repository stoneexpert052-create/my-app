import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Marble & Granite Products with Live Prices',
  description: 'Browse local and imported marble, granite, tiles and vanities with live rates per sq ft and instant calculators.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
