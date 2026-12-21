import type { Metadata } from 'next';
import { SITE_URL, CORE_SEO_KEYWORDS } from '@/lib/seo';
import { getPriceData, marbleRows } from '@/lib/price-pages';
import { PricePageLayout } from '@/components/price-page-layout';

export const revalidate = 60;

const CANONICAL = `${SITE_URL}/marble-price-in-pakistan`;
const TITLE = 'Best Marble Price in Pakistan | Stone Expert';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: TITLE },
    description:
      'Best marble price in Pakistan — live rates per sq ft for local and imported marble at Stone Expert, Islamabad. Local marble from PKR 95 per sq ft, imported marble and gangsaw slabs, with fixing and delivery rates.',
    keywords: [
      'Best Marble Price in Pakistan',
      'Marble Price in Pakistan',
      'Marble Price Pakistan',
      'Marble Rates Pakistan',
      'Ziarat White Marble Price in Pakistan',
      'Marble Supplier Pakistan',
      'Stone Expert Pakistan',
      ...CORE_SEO_KEYWORDS,
    ],
    alternates: { canonical: CANONICAL },
    openGraph: {
      title: TITLE,
      description:
        'Live marble rates across Pakistan from Stone Expert — local marble, imported marble and gangsaw slabs per sq ft, with fixing and delivery rates.',
      url: CANONICAL,
      siteName: 'Stone Expert',
      locale: 'en_PK',
      type: 'website',
    },
  };
}

export default async function MarblePriceInPakistanPage() {
  const data = await getPriceData();
  const rows = marbleRows(data);
  const local = rows.filter((r) => r.kind === 'Local Marble');
  const imported = rows.filter((r) => r.kind === 'Imported Marble');
  const cheapest = local[0];
  const dearest = rows[rows.length - 1];
  return (
    <PricePageLayout
      h1="Best Marble Price in Pakistan"
      intro={[
        'Pakistan has some of the best marble in the world, and most of it is quarried here — Ziarat, Badal, Sunny, Tavera, Silky Black and more. Stone Expert, based at Plot # 375-A, Potohar Road, I-9/3, Islamabad, lists its live rates per square foot below. When a rate changes in our admin panel, this page shows the new rate automatically.',
        cheapest && dearest
          ? `Local marble in our live list starts at ${cheapest.name} from PKR ${cheapest.startingPrice.toLocaleString('en-PK')} per sq ft, while premium imported marble goes up to ${dearest.name} at PKR ${dearest.startingPrice.toLocaleString('en-PK')} per sq ft. The gap is mostly the stone itself: local stone is cut and polished in Pakistan, imported stone is shipped in.`
          : 'Local marble is the cheapest option in Pakistan, while imported marble and gangsaw slabs cost more and suit premium work.',
      ]}
      rows={rows}
      tableNote="Marble rates in Pakistan, lowest starting price first. Tap a marble name to open its product page with calculators for flooring, stairs, kitchen and vanity."
      data={data}
      sections={[
        {
          heading: 'Local Marble vs Imported Marble in Pakistan',
          paragraphs: [
            `Local marble (${local.length} stones in our live list) is quarried in Pakistan — Balochistan, Khyber Pakhtunkhwa and Punjab. It is hard-wearing, easy to repolish, and the cheapest way to floor a house. Badal Grey, Sunny White and Tavera Light cover most homes at under PKR 200 per sq ft for floor sizes.`,
            `Imported marble (${imported.length} stones in our live list) comes from abroad — Italy, China, Turkey and others. Panda Karara, Tassus White and Star Gold are the usual choices for counters, feature walls and premium floors, where the pattern matters more than the price.`,
          ],
        },
        {
          heading: 'What a Marble Floor Really Costs',
          paragraphs: [
            'A floor is never just the marble rate. Add fixing labour (simple floor PKR 60 per sq ft, gangsaw sheet flooring PKR 250–350), edge profiling, polishing (PKR 60 per sq ft without epoxy) and delivery (PKR 6,000 per Suzuki trip, up to 200 sq ft). A 1,000 sq ft floor in Badal Grey at PKR 160, for example, is PKR 160,000 for the marble, plus PKR 60,000 fixing, plus five delivery trips at PKR 30,000 — always ask for the full quotation, not just the marble rate.',
            'Stone Expert gives one detailed quotation for every job — product picture, sizes, pieces, labour detail, delivery line and instalments — so the same design is used whether the quotation comes from a calculator or from our team.',
          ],
        },
      ]}
      faqs={[
        {
          q: 'What is the cheapest marble in Pakistan?',
          a: 'Among our live rates, Sunny White and Badal Grey are the cheapest, starting under PKR 200 per sq ft for 12"x24" floor sizes. They are Pakistani stones, easy to repolish and good for rooms and galleries.',
        },
        {
          q: 'What is the most expensive marble in Pakistan?',
          a: 'Premium imported marble and gangsaw slabs cost the most — in our live list, Tassus White and Wave Brown are at the top end, above PKR 2,900 per sq ft. The rate depends on grade, thickness and slab size.',
        },
        {
          q: 'Why do marble prices vary so much?',
          a: 'Three reasons: the stone (local vs imported), the grade (ordinary vs supreme), and the size (a 12"x24" tile, a 24" counter and a gangsaw slab of the same stone all have different rates). Always confirm the size with the price.',
        },
        {
          q: 'Do you deliver marble outside Islamabad and Rawalpindi?',
          a: 'Delivery by Suzuki at PKR 6,000 per trip (up to 200 sq ft) covers Rawalpindi and Islamabad. For other cities, send your sizes on WhatsApp (0339-9991052) and we will quote delivery for your city.',
        },
      ]}
      related={[
        { href: '/marble-price-in-islamabad', label: 'Marble Price in Islamabad' },
        { href: '/marble-price-in-rawalpindi', label: 'Marble Price in Rawalpindi' },
        { href: '/best-marble-price-in-islamabad', label: 'Best Marble Price in Islamabad' },
        { href: '/granite-price-in-pakistan', label: 'Granite Price in Pakistan' },
      ]}
    />
  );
}
