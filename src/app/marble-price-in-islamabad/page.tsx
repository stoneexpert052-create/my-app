import type { Metadata } from 'next';
import { SITE_URL, CORE_SEO_KEYWORDS } from '@/lib/seo';
import { getPriceData, marbleRows } from '@/lib/price-pages';
import { PricePageLayout } from '@/components/price-page-layout';

export const revalidate = 60;

const CANONICAL = `${SITE_URL}/marble-price-in-islamabad`;
const TITLE = 'Best Marble Price in Islamabad | Stone Expert';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: TITLE },
    description:
      'Best marble price in Islamabad — live rates per sq ft for local and imported marble at Stone Expert, Plot # 375-A, Potohar Road, I-9/3, Islamabad. Ziarat White, Badal Grey, Sunny White and more, with fixing and delivery rates.',
    keywords: [
      'Best Marble Price in Islamabad',
      'Marble Price in Islamabad',
      'Marble Price Islamabad',
      'Ziarat White Marble Price in Islamabad',
      'Badal Grey Marble Price in Islamabad',
      'Stone Expert Islamabad',
      'Marble Supplier Islamabad',
      'Marble Factory Islamabad',
      ...CORE_SEO_KEYWORDS,
    ],
    alternates: { canonical: CANONICAL },
    openGraph: {
      title: TITLE,
      description:
        'Live marble rates in Islamabad from Stone Expert — local and imported marble per sq ft, fixing labour and delivery charges.',
      url: CANONICAL,
      siteName: 'Stone Expert',
      locale: 'en_PK',
      type: 'website',
    },
  };
}

export default async function MarblePriceInIslamabadPage() {
  const data = await getPriceData();
  return (
    <PricePageLayout
      h1="Best Marble Price in Islamabad"
      intro={[
        'Stone Expert is a marble factory and supplier at Plot # 375-A, Potohar Road, I-9/3, Islamabad. The rates below are our live rates per square foot — the same rates you will find in the app and at the factory. When a rate changes in our admin panel, this page shows the new rate automatically.',
        'Local marble is the cheapest way to floor a house in Islamabad — Badal Grey and Sunny White start under PKR 200 per sq ft — while imported marble and gangsaw slabs cost more and suit counters, feature walls and premium floors. Always check the size with the price: a counter 24", 36", 48" or a gangsaw slab each has its own rate.',
      ]}
      rows={marbleRows(data)}
      tableNote="Marble rates in Islamabad, lowest starting price first. Tap a marble name to open its product page with calculators for flooring, stairs, kitchen and vanity."
      data={data}
      sections={[
        {
          heading: 'How Marble Prices Work in Islamabad',
          paragraphs: [
            'The price depends on the stone, the grade, the thickness and the size you buy. A 12"x24" floor tile costs far less per sq ft than a 2 cm counter slab of the same stone, and a gangsaw slab costs more again because it is a full large sheet. That is why one product can show several prices — they are different sizes, not different stones.',
            'Local marble from Pakistan — Ziarat, Badal, Sunny, Tavera, Silky Black — is cut and polished here, so it is cheaper and easy to repolish later. Imported marble — Panda Karara, Tassus White, Star Gold and others — is shipped in, so the rate is higher, but the pattern and polish suit premium work.',
          ],
        },
        {
          heading: 'What Else to Budget For',
          paragraphs: [
            'The marble is often the cheap part — the real price sits in the work on top of it. Fixing labour, edge profiling (takkar), polishing and delivery all add up. Before work starts, Stone Expert visits your site, draws the layout in AutoCAD and shows you the piece sizes, so you approve the design first and there are no surprises later.',
          ],
        },
      ]}
      faqs={[
        {
          q: 'What is the cheapest marble in Islamabad?',
          a: 'Among our live rates, Sunny White and Badal Grey are the cheapest floor marbles, starting under PKR 200 per sq ft for 12"x24" sizes. They suit rooms, galleries and budget floors, and they repolish well.',
        },
        {
          q: 'How much does Ziarat White cost in Islamabad?',
          a: 'Ziarat White starts at PKR 1,200 per sq ft for a counter 2 cm size in our live list, with gangsaw slabs higher. The final rate depends on grade and size — check the live table above for the current rate.',
        },
        {
          q: 'Does the price include fixing?',
          a: 'No — the table shows the marble rate only. Fixing labour is separate: simple floor PKR 60 per sq ft, counter and stairs PKR 150–200, big gangsaw sheet flooring PKR 250–350, and mechanical fixing PKR 200–250 per sq ft.',
        },
        {
          q: 'Do you deliver marble in Islamabad?',
          a: 'Yes. One Suzuki trip is a fixed PKR 6,000 and carries up to 200 sq ft. Above 200 sq ft we add more trips at the same per-trip rate.',
        },
        {
          q: 'Can I see the marble before buying?',
          a: 'Yes — visit the factory at Plot # 375-A, Potohar Road, I-9/3, Islamabad, or send your sizes on WhatsApp (0339-9991052) and we will prepare a quotation in the same detailed bill design for every calculator.',
        },
      ]}
      related={[
        { href: '/marble-price-in-rawalpindi', label: 'Marble Price in Rawalpindi' },
        { href: '/marble-price-in-pakistan', label: 'Marble Price in Pakistan' },
        { href: '/best-marble-price-in-islamabad', label: 'Best Marble Price in Islamabad' },
        { href: '/granite-price-in-pakistan', label: 'Granite Price in Pakistan' },
      ]}
    />
  );
}
