import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Track Your Order',
  description: 'Enter your Order ID to see your Stone Expert order status, or ask on WhatsApp.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
