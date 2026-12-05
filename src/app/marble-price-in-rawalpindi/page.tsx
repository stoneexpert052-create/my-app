import type { Metadata } from 'next';
import { SITE_URL, CORE_SEO_KEYWORDS } from '@/lib/seo';
import { getPriceData, marbleRows } from '@/lib/price-pages';
import { PricePageLayout } from '@/components/price-page-layout';

export const revalidate = 60;

const CANONICAL = `${SITE_URL}/marble-price-in-rawalpindi`;
const TITLE = 'Best Marble Price in Rawalpindi | Stone Expert';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: TITLE },
    description:
      'Best marble price in Rawalpindi — live rates per sq ft for local and imported marble at Stone Expert, I-9/3 Islamabad, serving Rawalpindi with Suzuki delivery. Badal Grey, Sunny White, Ziarat White and more.',
    keywords: [
      'Best Marble Price in Rawalpindi',
      'Marble Price in Rawalpindi',
      'Marble Price Rawalpindi',
      'Marble Supplier Rawalpindi',
      'Marble Factory Rawalpindi',
      'Ziarat White Marble Price in Rawalpindi',
      'Stone Expert Rawalpindi',
      ...CORE_SEO_KEYWORDS,
    ],
    alternates: { canonical: CANONICAL },
    openGraph: {
      title: TITLE,
      description:
        'Live marble rates for Rawalpindi from Stone Expert — local and imported marble per sq ft, fixing labour and Suzuki delivery charges.',
      url: CANONICAL,
      siteName: 'Stone Expert',
      locale: 'en_PK',
      type: 'website',
    },
  };
}

export default async function MarblePriceInRawalpindiPage() {
  const data = await getPriceData();
  const rows = marbleRows(data);
  // Rawalpindi angle: local marble first (the usual Rawalpindi home choice),
  // then imported marble — same live rates as Islamabad, same factory.
  const ordered = [
    ...rows.filter((r) => r.kind === 'Local Marble'),
    ...rows.filter((r) => r.kind === 'Imported Marble'),
  ];
  return (
    <PricePageLayout
      h1="Best Marble Price in Rawalpindi"
      intro={[
        'Stone Expert serves Rawalpindi from its factory at Plot # 375-A, Potohar Road, I-9/3, Islamabad — a short drive from Rawalpindi, with delivery by Suzuki. The rates below are our live rates per square foot, the same rates as in Islamabad and in the app. When a rate changes in our admin panel, this page shows the new rate automatically.',
        'Most homes in Rawalpindi choose local marble first: Badal Grey, Sunny White and Tavera Light for floors, Silky Black for borders, and Ziarat White where a premium white is wanted. Imported marble is listed after the local stones for counters and feature work.',
      ]}
      rows={ordered}
      tableNote="Marble rates for Rawalpindi — local marble first, then imported marble. Tap a marble name to open its product page with calculators for flooring, stairs, kitchen and vanity."
      data={data}
      sections={[
        {
          heading: 'Marble for Rawalpindi Homes',
          paragraphs: [
            'Rawalpindi houses usually mix two or three stones: a budget local marble for rooms and galleries, a harder stone for stairs, and one premium stone for the lounge or entrance. Badal Grey and Sunny White keep the floor budget low; Black and Gold or Star Gold give the lounge its look without imported prices.',
            'For kitchens and vanities, counters are cut from slabs — 24", 36", 48" or 52" — and each size has its own rate, so ask for the size with the price. Our team can visit your site in Rawalpindi, take measurements and draw the layout in AutoCAD before any cutting starts.',
          ],
        },
        {
          heading: 'Delivery to Rawalpindi',
          paragraphs: [
            'Delivery in Rawalpindi and Islamabad works the same way: one Suzuki trip is a fixed PKR 6,000 and carries up to 200 sq ft. A normal house floor of 500 sq ft needs three trips, which is PKR 18,000 in delivery. The delivery line is shown separately in every quotation, so you always see what the marble costs and what the delivery costs.',
          ],
        },
      ]}
      faqs={[
        {
          q: 'Is marble cheaper in Rawalpindi or Islamabad?',
          a: 'The marble rate is the same — it comes from the same factory in I-9/3, Islamabad. Only the delivery differs by distance, and our Suzuki delivery is a fixed PKR 6,000 per trip (up to 200 sq ft) in both Rawalpindi and Islamabad.',
        },
        {
          q: 'Which marble is best for a house in Rawalpindi?',
          a: 'For most houses, Badal Grey or Sunny White for floors, Tavera Light for lounges, and Ziarat White for a premium look. Stairs usually take a harder stone such as Black and Gold or a granite.',
        },
        {
          q: 'Do you visit sites in Rawalpindi for measurement?',
          a: 'Yes. Our representative visits your site, takes measurements and prepares the quotation. Stone Expert also draws the layout in AutoCAD on site so you approve the design before work starts.',
        },
        {
          q: 'How much is fixing in Rawalpindi?',
          a: 'Fixing labour is the same as Islamabad: simple floor PKR 60 per sq ft, counter and stairs PKR 150–200, big gangsaw sheet flooring PKR 250–350, and mechanical fixing PKR 200–250 per sq ft.',
        },
      ]}
      related={[
        { href: '/marble-price-in-islamabad', label: 'Marble Price in Islamabad' },
        { href: '/marble-price-in-pakistan', label: 'Marble Price in Pakistan' },
        { href: '/best-marble-price-in-islamabad', label: 'Best Marble Price in Islamabad' },
        { href: '/granite-price-in-pakistan', label: 'Granite Price in Pakistan' },
      ]}
    />
  );
}
