'use client';

// ---------------------------------------------------------------------------
// Unified Hub — ONE clear arrangement for Orders, Cutting Optimizer,
// Representatives and Customer Cards, so nothing looks separate anymore.
// (Sir's order, 2026-12-06: order section, optimizer and reps were three
// separate confusing sections; they now live together here.)
// ---------------------------------------------------------------------------

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ShoppingCart, Scissors, UserCheck, IdCard, ArrowRight, Activity, Clock } from 'lucide-react';
import type { Order, Representative, SiteVisitJob } from '@/lib/types';
import { getOrders, getRepresentatives, getRepresentativeJobs } from '@/lib/admin-actions';
import {
  buildCustomerCards,
  getCustomerCardMeta,
  getRepActivity,
  localDayKey,
  todayLocalKey,
  SOURCE_LABELS,
  SOURCE_BADGE_CLASS,
  ACTIVITY_LABELS,
  type CustomerCard,
  type RepActivity,
} from '@/lib/customer-cards';

export default function UnifiedHubPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [reps, setReps] = useState<Representative[]>([]);
  const [jobs, setJobs] = useState<SiteVisitJob[]>([]);
  const [activities, setActivities] = useState<RepActivity[]>([]);
  const [cards, setCards] = useState<CustomerCard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [fetchedOrders, fetchedReps, fetchedJobs, fetchedActivity, meta] = await Promise.all([
          getOrders().catch(() => [] as Order[]),
          getRepresentatives().catch(() => [] as Representative[]),
          getRepresentativeJobs().catch(() => [] as SiteVisitJob[]),
          getRepActivity().catch(() => [] as RepActivity[]),
          getCustomerCardMeta().catch(() => ({})),
        ]);
        if (!active) return;
        setOrders(fetchedOrders);
        setReps(fetchedReps);
        setJobs(fetchedJobs);
        setActivities(fetchedActivity);
        setCards(buildCustomerCards(fetchedOrders, fetchedJobs, meta, fetchedActivity, { includeAudit: true }));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const todayKey = todayLocalKey();
  const todayActivities = activities.filter(a => localDayKey(a.createdAt) === todayKey);
  const todayOrders = orders.filter(o => localDayKey(o.date) === todayKey);
  const activeReps = reps.filter(r => r.isActive);
  const recentOrders = orders.slice(0, 5);
  const recentCards = cards.slice(0, 5);

  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB');
  };

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-8">
      <div>
        <h1 className="font-headline text-2xl font-bold md:text-3xl">
          ایک جگہ — سب کچھ (Unified Hub)
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          آرڈر، کٹنگ آپٹیمائزر، نمائندے اور کسٹمر کارڈ — سب ایک ہی جگہ، کچھ بھی الگ نہیں۔
          Orders, cutting optimizer, representatives and customer cards — all in one place.
        </p>
      </div>

      {/* Four sections, together */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-sky-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-sky-600" />
              آرڈر (Orders)
            </CardTitle>
            <CardDescription>ایپ، نمائندے اور ایڈمن — سب کے آرڈر</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black">{orders.length}</div>
            <p className="text-xs text-muted-foreground">کل آرڈر · آج {todayOrders.length} نئے</p>
            <Button asChild className="mt-3 w-full" variant="outline">
              <Link href="/dashboard/orders">آرڈر دیکھیں <ArrowRight className="w-4 h-4" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Scissors className="w-5 h-5 text-emerald-600" />
              کٹنگ آپٹیمائزر (Cutting Optimizer)
            </CardTitle>
            <CardDescription>سلیب کٹنگ، مینوئل آرڈر اور بل</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black">{jobs.length}</div>
            <p className="text-xs text-muted-foreground">نمائندوں کے سائٹ بل · مینوئل آرڈر بھی یہیں</p>
            <Button asChild className="mt-3 w-full bg-emerald-600 hover:bg-emerald-700 text-white">
              <Link href="/dashboard/manual-orders">آپٹیمائزر کھولیں <ArrowRight className="w-4 h-4" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-purple-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-purple-600" />
              نمائندے (Representatives)
            </CardTitle>
            <CardDescription>آج کس نے کیا کیا — سیو کیا یا نہیں</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black">{activeReps.length}</div>
            <p className="text-xs text-muted-foreground">فعال نمائندے · آج {todayActivities.length} سرگرمیاں</p>
            <Button asChild className="mt-3 w-full" variant="outline">
              <Link href="/dashboard/representatives">نمائندے دیکھیں <ArrowRight className="w-4 h-4" /></Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-amber-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <IdCard className="w-5 h-5 text-amber-600" />
              کسٹمر کارڈ (Customer Cards)
            </CardTitle>
            <CardDescription>ہر کسٹمر کا ایک کارڈ — سب کچھ ایک جگہ</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black">{cards.length}</div>
            <p className="text-xs text-muted-foreground">کسٹمر اکاؤنٹ · آرڈر، بل، چالان سب اندر</p>
            <Button asChild className="mt-3 w-full bg-amber-600 hover:bg-amber-700 text-white">
              <Link href="/dashboard/customers">کارڈ دیکھیں <ArrowRight className="w-4 h-4" /></Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Today's rep activity — saved or not, everything shows here */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-purple-600" />
            آج نمائندوں نے کیا کیا (Today&apos;s Rep Activity)
          </CardTitle>
          <CardDescription>
            کسٹمر کا نام ڈالا یا نہیں، بل بنایا یا نہیں، سیو کیا یا نہیں — سب کچھ یہیں نظر آتا ہے۔
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">لوڈ ہو رہا ہے…</p>
          ) : todayActivities.length === 0 ? (
            <p className="text-sm text-muted-foreground">آج ابھی تک کوئی سرگرمی ریکارڈ نہیں ہوئی۔</p>
          ) : (
            <ul className="space-y-2">
              {todayActivities.slice(0, 15).map(a => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm">
                  <span className="font-bold">{a.representativeName}</span>
                  <span className="text-muted-foreground">· {ACTIVITY_LABELS[a.type]}</span>
                  <span className="font-medium">
                    {a.customerName ? `${a.customerName} (${a.customerPhone || 'فون نہیں'})` : 'کسٹمر کا نام نہیں ڈالا'}
                  </span>
                  {a.billTotal ? <span className="tabular-nums">· PKR {a.billTotal.toLocaleString()}</span> : null}
                  <Badge variant={a.saved ? 'default' : 'secondary'} className="ml-auto">
                    {a.saved ? 'محفوظ ہوا' : 'محفوظ نہیں ہوا'}
                  </Badge>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {fmtTime(a.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent orders with source */}
        <Card>
          <CardHeader>
            <CardTitle>تازہ ترین آرڈر (Recent Orders)</CardTitle>
            <CardDescription>ہر آرڈر کے ساتھ لکھا ہے کہ کس نے کیا — ایپ، نمائندہ یا ایڈمن۔</CardDescription>
          </CardHeader>
          <CardContent>
            {recentOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">ابھی کوئی آرڈر نہیں۔</p>
            ) : (
              <ul className="space-y-2">
                {recentOrders.map(o => {
                  const src = (o as any).calculationDetails?.source;
                  const source: 'app' | 'representative' | 'admin' =
                    src === 'representative_portal' || src === 'representative' ? 'representative'
                    : src === 'admin' || src === 'admin_manual' ? 'admin'
                    : (o.id || '').startsWith('REP-ORD-') ? 'representative'
                    : (o.id || '').startsWith('ORD-MAN-') ? 'admin'
                    : 'app';
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm">
                      <span className="font-bold">{o.customerName}</span>
                      <span className="text-muted-foreground">{o.marbleName}</span>
                      <span className="tabular-nums font-semibold ml-auto">PKR {(Number(o.totalPrice) || 0).toLocaleString()}</span>
                      <Badge variant="outline" className={SOURCE_BADGE_CLASS[source]}>{SOURCE_LABELS[source].ur}</Badge>
                      <span className="text-xs text-muted-foreground">{fmtDate(o.date)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link href="/dashboard/orders">تمام آرڈر دیکھیں</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Recent customer cards */}
        <Card>
          <CardHeader>
            <CardTitle>تازہ کسٹمر کارڈ (Recent Customers)</CardTitle>
            <CardDescription>جن کسٹمرز کا تازہ کام ہوا — کارڈ کھول کر سب کچھ دیکھیں۔</CardDescription>
          </CardHeader>
          <CardContent>
            {recentCards.length === 0 ? (
              <p className="text-sm text-muted-foreground">ابھی کوئی کسٹمر کارڈ نہیں۔</p>
            ) : (
              <ul className="space-y-2">
                {recentCards.map(c => (
                  <li key={c.key} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm">
                    <span className="font-bold">{c.name}</span>
                    <span className="text-muted-foreground tabular-nums">{c.phone}</span>
                    <span className="ml-auto text-xs">{c.totalOrders} آرڈر · PKR {(c.totalSpent || 0).toLocaleString()}</span>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/customers?key=${encodeURIComponent(c.key)}`}>کارڈ کھولیں</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link href="/dashboard/customers">تمام کسٹمر کارڈ دیکھیں</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
