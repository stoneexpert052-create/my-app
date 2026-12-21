import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Build Your Home — Cost Estimator',
  description: 'Estimate marble, granite and finishing costs for a new home in Islamabad–Rawalpindi.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
