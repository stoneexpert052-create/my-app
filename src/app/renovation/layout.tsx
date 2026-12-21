import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Renovation & Marble Polishing',
  description: 'Marble polishing, repair and renovation services in Islamabad–Rawalpindi with an instant cost estimate.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
