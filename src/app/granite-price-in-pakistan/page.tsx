import type { Metadata } from 'next';
import { SITE_URL, CORE_SEO_KEYWORDS } from '@/lib/seo';
import { getPriceData, graniteRows } from '@/lib/price-pages';
import { PricePageLayout } from '@/components/price-page-layout';

export const revalidate = 60;

const CANONICAL = `${SITE_URL}/granite-price-in-pakistan`;
const TITLE = 'Granite Price in Pakistan | Stone Expert';

export function generateMetadata(): Metadata {
  return {
    title: { absolute: TITLE },
    description:
      'Granite price in Pakistan — live rates per sq ft for granite at Stone Expert, Islamabad. Black Galaxy, Labrador, Emerald Pearl, California Gold and more, with fixing and delivery rates.',
    keywords: [
      'Granite Price in Pakistan',
      'Granite Price Pakistan',
      'Best Granite Price in Pakistan',
      'Granite Price in Islamabad',
      'Granite Price in Rawalpindi',
      'Black Galaxy Granite Price Pakistan',
      'Kitchen Granite Price Pakistan',
      'Stone Expert Pakistan',
      ...CORE_SEO_KEYWORDS,
    ],
    alternates: { canonical: CANONICAL },
    openGraph: {
      title: TITLE,
      description:
        'Live granite rates across Pakistan from Stone Expert — granite per sq ft for kitchen counters, stairs and floors, with fixing and delivery rates.',
      url: CANONICAL,
      siteName: 'Stone Expert',
      locale: 'en_PK',
      type: 'website',
    },
  };
}

export default async function GranitePriceInPakistanPage() {
  const data = await getPriceData();
  return (
    <PricePageLayout
      h1="Granite Price in Pakistan"
      intro={[
        'Granite is the hardest stone we sell — harder than marble, harder to scratch, and the usual choice for kitchen counters and stairs. Stone Expert, based at Plot # 375-A, Potohar Road, I-9/3, Islamabad, lists its live granite rates per square foot below. When a rate changes in our admin panel, this page shows the new rate automatically.',
        'Granite rates run from budget local granite under PKR 500 per sq ft to premium imported granite above PKR 2,500. The size matters as much as the stone: a 24" counter, a 36" counter and a 48" slab of the same granite each have their own rate.',
      ]}
      rows={graniteRows(data)}
      tableNote="Granite rates in Pakistan, lowest starting price first. Tap a granite name to open its product page with calculators for kitchen tops, stairs and vanities."
      data={data}
      sections={[
        {
          heading: 'Granite vs Marble — Which One?',
          paragraphs: [
            'Granite is harder and less porous than marble, so it suits kitchens, stairs and anywhere water and wear are heavy. Marble is softer and easier to polish to a mirror finish, so it suits floors, lounges and feature walls. Many houses use both: granite for the kitchen and stairs, marble for the floors.',
            'Granite also needs less care — a spill on a granite counter wipes off, while marble needs sealing. That is why kitchen tops in Pakistan are almost always granite, even in houses floored entirely in marble.',
          ],
        },
        {
          heading: 'Granite for Kitchen Counters',
          paragraphs: [
            'A kitchen counter is usually a 24", 36" or 48" granite slab with edge profiling (takkar) on the front and a backsplash behind. The counter rate is per sq ft for the size you choose, and the edge work, sink cut-out and fixing are charged separately. Send your kitchen sizes on WhatsApp (0339-9991052) and we will prepare a full quotation — counter, backsplash, front overhang, fixing and delivery on one detailed bill.',
          ],
        },
      ]}
      faqs={[
        {
          q: 'What is the cheapest granite in Pakistan?',
          a: 'Among our live rates, Dir White and Emperial White are the cheapest granites, starting under PKR 500 per sq ft for 24" sizes. They suit white counters and stairs on a budget.',
        },
        {
          q: 'How much does Black Galaxy granite cost in Pakistan?',
          a: 'Black Galaxy starts at PKR 2,700 per sq ft for a 48" slab in our live list. It is a premium black granite with gold star specks, mostly used for counters and feature walls.',
        },
        {
          q: 'Is granite better than marble for a kitchen?',
          a: 'Yes, for most kitchens. Granite is harder, less porous and more stain-resistant than marble, so it handles water, heat and cutting better. Marble is better for floors and feature walls where the polish matters most.',
        },
        {
          q: 'What does granite fixing cost?',
          a: 'Counter slab, window sill, coping and stairs are PKR 150–200 per sq ft in labour, and mechanical fixing is PKR 200–250 per sq ft. Delivery is PKR 6,000 per Suzuki trip (up to 200 sq ft) in Rawalpindi and Islamabad.',
        },
      ]}
      related={[
        { href: '/marble-price-in-islamabad', label: 'Marble Price in Islamabad' },
        { href: '/marble-price-in-rawalpindi', label: 'Marble Price in Rawalpindi' },
        { href: '/marble-price-in-pakistan', label: 'Marble Price in Pakistan' },
        { href: '/best-marble-price-in-islamabad', label: 'Best Marble Price in Islamabad' },
      ]}
    />
  );
}
