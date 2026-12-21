import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Marble Fixing & Polishing Services',
  description: 'Marble and granite fixing, polishing and delivery services in Islamabad–Rawalpindi.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
