import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Contact Stone Expert',
  description: 'Call, WhatsApp or visit Stone Expert at Plot # 375-A, Potohar Road, I-9/3, Islamabad for marble and granite quotations.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
