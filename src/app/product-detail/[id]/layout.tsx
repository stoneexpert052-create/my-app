import type { Metadata } from 'next';
import { resolveProductForSeo } from '@/lib/product-seo';
import {
  SITE_URL,
  CORE_SEO_KEYWORDS,
  getSeoImageUrl,
  getSeoImageAlt,
} from '@/lib/seo';

// Same wording as the root layout default — used when a product id is unknown
// so no data is ever invented.
const GENERIC_TITLE =
  'Stone Expert | Marble Price in Islamabad, Rawalpindi & Pakistan — Best Marble Factory, Supplier, Fixer & Granite Polish';
const GENERIC_DESCRIPTION =
  'Check latest Marble Price in Islamabad, Marble Price in Rawalpindi & Marble Price in Pakistan directly from Stone Expert — Best Marble Factory, Best Marble Supplier, Best Marble Fixer, Best Marble Polisher & Best Marble and Granite Polish in I-9/3 Islamabad. ماربل پرائس ان اسلام آباد، راولپنڈی اور پاکستان۔';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const cleanId = decodeURIComponent(id || '');
  const canonical = `${SITE_URL}/product-detail/${encodeURIComponent(cleanId)}`;

  const product = await resolveProductForSeo(cleanId);

  if (!product) {
    return {
      title: { absolute: GENERIC_TITLE },
      description: GENERIC_DESCRIPTION,
      keywords: CORE_SEO_KEYWORDS,
      alternates: { canonical },
    };
  }

  const title = `${product.name} Price in Islamabad, Rawalpindi & Pakistan | Stone Expert`;
  const description = [
    `${product.name} (${product.materialType}) — check latest price in Islamabad, Rawalpindi & Pakistan at Stone Expert, I-9/3 Islamabad.`,
    product.description ? product.description.slice(0, 120) : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const keywords = [
    product.name,
    `${product.name} Price in Islamabad`,
    `${product.name} Price in Rawalpindi`,
    `${product.name} Price in Pakistan`,
    `${product.materialType} Price in Pakistan`,
    'Stone Expert',
    'Stone Expert Islamabad',
    ...CORE_SEO_KEYWORDS,
  ];

  const imageUrl = product.imageUrl
    ? getSeoImageUrl(product.imageUrl, product.name, {
        productId: product.id,
        absolute: true,
      })
    : undefined;

  return {
    // Absolute title: the root layout title template would otherwise
    // append " | Stone Expert — Marble Price in Islamabad..." a second time.
    title: { absolute: title },
    description,
    keywords,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      ...(imageUrl
        ? {
            images: [
              {
                url: imageUrl,
                alt: getSeoImageAlt(product.name, product.materialType),
              },
            ],
          }
        : {}),
    },
  };
}

export default function ProductDetailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
