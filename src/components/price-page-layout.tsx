'use client';

// This layout MUST stay a client component: it renders <Header />, whose
// tree (dynamic ssr:false dialog, Firebase auth) contains a component
// that is undefined when this layout is rendered as a Server Component.
// That was the live crash on every SEO price page ("Something went
// wrong" / prerender "Element type is invalid ... got: undefined").
// The page itself stays a Server Component and passes serializable
// price rows in as props.

import { Suspense } from 'react';
import Link from 'next/link';
import { Header } from '@/components/header';
import { Icons } from '@/components/icons';
import {
  CONTACT,
  DELIVERY_TEXT,
  FIXING_RATES,
  formatPkr,
  type PriceData,
  type PriceRow,
} from '@/lib/price-pages';

export type FaqItem = { q: string; a: string };

export type PricePageProps = {
  h1: string;
  intro: string[];
  rows: PriceRow[];
  tableNote: string;
  data: PriceData;
  sections: { heading: string; paragraphs: string[] }[];
  faqs: FaqItem[];
  related: { href: string; label: string }[];
};

export function PricePageLayout({
  h1,
  intro,
  rows,
  tableNote,
  data,
  sections,
  faqs,
  related,
}: PricePageProps) {
  return (
    <div className="flex min-h-screen w-full flex-col">
      {/* Header reads useSearchParams(); without a Suspense boundary the
          whole price page bails out to the error screen on static/ISR
          renders ("Something went wrong"). Keep the boundary here. */}
      <Suspense fallback={<div className="h-16 md:h-28" aria-hidden="true" />}>
        <Header />
      </Suspense>
      <main className="flex-1 bg-background mt-16 md:mt-28">
        <section className="w-full py-10 md:py-16">
          <div className="container px-4 md:px-6 max-w-4xl mx-auto space-y-6">
            <h1 className="font-headline text-3xl font-extrabold tracking-tight sm:text-4xl md:text-5xl">
              {h1}
            </h1>
            {intro.map((p) => (
              <p key={p.slice(0, 40)} className="text-muted-foreground text-sm sm:text-base md:text-lg leading-relaxed">
                {p}
              </p>
            ))}
            <p className="text-xs text-muted-foreground">
              {data.source === 'live'
                ? 'Rates below are the live rates from Stone Expert — they update whenever a rate is changed in the admin panel.'
                : 'Live rates could not be reached just now, so the rates below are from the saved catalogue. Please check again shortly for the latest live rates.'}
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/products" className="inline-flex items-center justify-center rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                Calculate My Price
              </Link>
              <a href="https://wa.me/923399991052?text=Assalam-o-Alaikum%2C%20I%20want%20a%20free%20site%20measurement%20and%20quotation." target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center rounded-md border px-5 py-2.5 text-sm font-semibold hover:bg-accent">
                WhatsApp for Free Measurement
              </a>
            </div>

            <h2 className="font-headline text-2xl font-bold pt-4">Marble &amp; Granite Rates — Size-wise Price per Sq Ft</h2>
            <p className="text-sm text-muted-foreground">{tableNote}</p>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/60 text-left">
                    <th className="px-3 py-2 font-semibold">Marble / Granite</th>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Size-wise Rates (per sq ft)</th>
                                        <th className="px-3 py-2 font-semibold">Best Use</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr className="border-t">
                      <td colSpan={4} className="px-3 py-4 text-muted-foreground">
                        Rates are being updated. Please ask on WhatsApp {CONTACT.whatsapp} for today&apos;s rate.
                      </td>
                    </tr>
                  )}
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="px-3 py-2 font-medium">
                        <Link href={`/product-detail/${encodeURIComponent(r.id)}`} className="hover:text-primary underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{r.kind}</td>
                      <td className="px-3 py-2">
                        <ul className="space-y-0.5">
                          {(r.sizeRates?.length ? r.sizeRates : [{ size: r.sizeLabel, price: r.startingPrice }]).map((sr, i) => (
                            <li key={i} className="flex items-baseline gap-2 whitespace-nowrap">
                              <span className="font-bold text-muted-foreground">{sr.size}</span>
                              <span className="font-semibold">{formatPkr(sr.price)} / sq ft</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{r.bestUse}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Every size rate is listed smallest first — 24&quot; on top, then 36&quot;, 48&quot;, 52&quot; and
              gangsaw below — so always match the rate with your size. Final rate depends on grade,
              thickness and slab size; confirm before you order.
            </p>

            {sections.map((s) => (
              <div key={s.heading} className="space-y-3 pt-4">
                <h2 className="font-headline text-2xl font-bold">{s.heading}</h2>
                {s.paragraphs.map((p) => (
                  <p key={p.slice(0, 40)} className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                    {p}
                  </p>
                ))}
              </div>
            ))}

            <div className="space-y-3 pt-4">
              <h2 className="font-headline text-2xl font-bold">Fixing Labour Rates</h2>
              <p className="text-sm text-muted-foreground">
                These are the labour rates when you provide the marble and Stone Expert does the fixing:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
                {FIXING_RATES.map((f) => (
                  <li key={f.work}>
                    {f.work} — <span className="font-semibold text-foreground">{f.rate}</span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">
                Fixing with normal market bond adds PKR 50 per sq ft. Stone Expert also does on-site
                AutoCAD drawing before work starts, so you approve the layout first, and polishing on a
                twelve-pad machine — polish without epoxy is PKR 60 per sq ft.
              </p>
            </div>

            <div className="space-y-3 pt-4">
              <h2 className="font-headline text-2xl font-bold">Delivery Charges</h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">{DELIVERY_TEXT}</p>
            </div>

            <div className="space-y-3 pt-4">
              <h2 className="font-headline text-2xl font-bold">Frequently Asked Questions</h2>
              {faqs.map((f) => (
                <div key={f.q} className="space-y-1">
                  <h3 className="font-semibold">{f.q}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>

            <div className="space-y-3 pt-4">
              <h2 className="font-headline text-2xl font-bold">Contact Stone Expert</h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                {CONTACT.name}, {CONTACT.address}. Phone{' '}
                <a href="tel:03003634052" className="hover:text-primary underline">{CONTACT.phone}</a>{' '}
                — WhatsApp{' '}
                <a href="https://wa.me/923399991052" target="_blank" rel="noopener noreferrer" className="hover:text-primary underline">
                  {CONTACT.whatsapp}
                </a>
                . Visit the factory to see slabs in person, or ask for a rate on WhatsApp.
              </p>
              <p className="text-sm text-muted-foreground">
                Related price pages:{' '}
                {related.map((r, i) => (
                  <span key={r.href}>
                    {i > 0 ? ' • ' : ''}
                    <Link href={r.href} className="hover:text-primary underline">{r.label}</Link>
                  </span>
                ))}
              </p>
            </div>
          </div>
        </section>
      </main>
      <footer className="flex w-full shrink-0 flex-col sm:flex-row items-center justify-between gap-4 border-t px-4 py-6 md:px-8 bg-muted/50">
        <Link href="/" className="flex items-center gap-2">
          <div className="h-8 w-8 relative flex items-center justify-center rounded-full overflow-hidden bg-slate-950 border border-slate-800 shrink-0">
            <Icons.logo alt="Stone Expert Logo" className="object-contain h-full w-full p-0.5" />
          </div>
          <span className="font-headline text-lg font-extrabold tracking-wider" style={{ color: '#dfb96c' }}>Stone Expert</span>
        </Link>
        <p className="text-xs text-foreground/70">
          Best Marble Factory, Supplier, Fixer &amp; Granite Polisher — {CONTACT.address}
        </p>
      </footer>
    </div>
  );
}
