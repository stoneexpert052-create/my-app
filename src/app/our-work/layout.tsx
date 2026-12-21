import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Our Work',
  description: 'Completed marble and granite projects by Stone Expert in Islamabad–Rawalpindi.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
