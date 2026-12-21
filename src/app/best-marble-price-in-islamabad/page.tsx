import type { Metadata } from 'next';
import { SITE_URL, CORE_SEO_KEYWORDS } from '@/lib/seo';
import { getPriceData, marbleRows, formatPkr } from '@/lib/price-pages';
import { PricePageLayout } from '@/components/price-page-layout';

export const revalidate = 60;

const CANONICAL = `${SITE_URL}/best-marble-price-in-islamabad`;
const TITLE = 'Best Marble Price in Islamabad — Best Value & Premium Picks | Stone Expert';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: TITLE },
    description:
      'Best marble price in Islamabad — the best-value marbles and the best premium picks at Stone Expert, I-9/3 Islamabad. Live rates per sq ft, how to get the best price, fixing and delivery rates.',
    keywords: [
      'Best Marble Price in Islamabad',
      'Best Marble Islamabad',
      'Cheapest Marble in Islamabad',
      'Best Value Marble Islamabad',
      'Premium Marble Islamabad',
      'Stone Expert Islamabad',
      'Marble Price in Islamabad',
      ...CORE_SEO_KEYWORDS,
    ],
    alternates: { canonical: CANONICAL },
    openGraph: {
      title: TITLE,
      description:
        'Best-value and best premium marble picks in Islamabad from Stone Expert — live rates per sq ft and how to get the best price.',
      url: CANONICAL,
      siteName: 'Stone Expert',
      locale: 'en_PK',
      type: 'website',
    },
  };
}

export default async function BestMarblePriceInIslamabadPage() {
  const data = await getPriceData();
  const rows = marbleRows(data);
  // Best value = the cheapest live marble rates; premium = the dearest.
  const bestValue = rows.slice(0, 15);
  const premium = [...rows].slice(-5).reverse();
  return (
    <PricePageLayout
      h1="Best Marble Price in Islamabad"
      intro={[
        'The "best" marble price in Islamabad is not always the lowest price — it is the best stone for your money. Below are the two lists that matter: the best-value marbles (lowest live rates that still look good and last) and the best premium picks (the stones people choose when the look matters most). All rates are live from Stone Expert — when a rate changes in our admin panel, this page shows the new rate automatically.',
        'A good rule: spend the budget on the rooms you live in, and use a cheaper local marble for bedrooms and galleries. The marble is often the cheap part — fixing, polishing and delivery decide the final bill, so compare the full quotation, not just the marble rate.',
      ]}
      rows={bestValue}
      tableNote="Best-value marble in Islamabad — the 15 lowest live starting rates per sq ft. Tap a marble name to open its product page with calculators for flooring, stairs, kitchen and vanity."
      data={data}
      sections={[
        {
          heading: 'Best Premium Picks in Islamabad',
          paragraphs: [
            premium.length
              ? `When the look matters most, our premium live rates run from ${premium[premium.length - 1].name} at ${formatPkr(premium[premium.length - 1].startingPrice)} per sq ft up to ${premium[0].name} at ${formatPkr(premium[0].startingPrice)} per sq ft. These are gangsaw slabs and imported stones for lounges, entrances, counters and feature walls.`
              : 'Premium imported marble and gangsaw slabs suit lounges, entrances, counters and feature walls.',
          ],
        },
        {
          heading: 'How to Get the Best Marble Price',
          paragraphs: [
            'First, compare the same size — a 12"x24" tile and a gangsaw slab of the same stone are different prices, so ask for the size with every rate. Second, visit the factory and see the slab before you buy; two slabs of the same stone can look very different. Third, let us draw your floor in AutoCAD on site before cutting starts — you approve the layout and the piece sizes, so nothing is wasted. Fourth, ask for the full quotation: marble, fixing, edge profiling, polishing and delivery, all on one detailed bill.',
            'Stone Expert also polishes on a twelve-pad machine (an ordinary machine has three pads), so the polish is better and lasts longer — polish without epoxy is PKR 60 per sq ft.',
          ],
        },
      ]}
      faqs={[
        {
          q: 'Which marble gives the best value in Islamabad?',
          a: 'Sunny White, Badal Grey and Tavera Light give the best value — low rates, hard-wearing, and easy to repolish. They suit most rooms and galleries, and the money saved can go into the lounge or the stairs.',
        },
        {
          q: 'Which marble is best for a premium lounge?',
          a: 'Ziarat White for a premium white floor, Black and Gold or Star Gold for a feature look, and Tassus White or Panda Karara for counters. Check the live premium rates in the table above.',
        },
        {
          q: 'Is the cheapest marble a bad choice?',
          a: 'Not for floors. Badal Grey and Sunny White are cheap because they are local and plentiful, not because they are weak — they have floored Pakistani houses for decades and repolish well.',
        },
        {
          q: 'Can I get a quotation before I decide?',
          a: 'Yes. Send your room sizes on WhatsApp (0339-9991052) or use the calculators in the app, and you will get one detailed quotation — marble, labour, delivery and instalments — in the same design every time.',
        },
      ]}
      related={[
        { href: '/marble-price-in-islamabad', label: 'Marble Price in Islamabad' },
        { href: '/marble-price-in-rawalpindi', label: 'Marble Price in Rawalpindi' },
        { href: '/marble-price-in-pakistan', label: 'Marble Price in Pakistan' },
        { href: '/granite-price-in-pakistan', label: 'Granite Price in Pakistan' },
      ]}
    />
  );
}
