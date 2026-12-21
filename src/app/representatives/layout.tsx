import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Regional Representatives',
  description: 'Stone Expert regional representatives for Islamabad, Rawalpindi and surrounding areas.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
