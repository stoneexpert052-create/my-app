'use client';

// ---------------------------------------------------------------------------
// Customer Cards — EVERY customer gets ONE card/account in their name.
// All orders land in that one card, from every source (app / representative /
// Sir-admin), each marked with its source. Opening a card shows everything:
// orders, bills, delivery + production challans, and details.
// The AUDIT section (activity log + profit/loss) stays WITH SIR — it is
// only rendered here in the admin panel, never in the rep portal.
// ---------------------------------------------------------------------------

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PreviewDialog } from '@/components/preview-dialog';
import { useToast } from '@/hooks/use-toast';
import { Search, IdCard, Eye, EyeOff, UserCheck, ShieldCheck, TrendingUp, TrendingDown, History } from 'lucide-react';
import type { Order, Representative, SiteVisitJob, Requirement } from '@/lib/types';
import {
  getOrders,
  getRepresentatives,
  getRepresentativeJobs,
} from '@/lib/admin-actions';
import config from '@/lib/config.json';
import {
  buildCustomerCards,
  getCustomerCardMeta,
  saveCustomerCardMeta,
  getRepActivity,
  SOURCE_LABELS,
  SOURCE_BADGE_CLASS,
  type CustomerCard,
  type CustomerCardMeta,
  type RepActivity,
} from '@/lib/customer-cards';

function getPrintData(order: Order | null, letterheadUrl: string) {
  if (!order || !order.calculationDetails) {
    return {
      letterheadUrl,
      details: order?.id || '',
      name: order?.customerName || '',
      phone: '',
      address: '',
      loadLocation: '',
      loadSize: '',
      date: order?.date || '',
      total: order?.totalPrice || 0,
      subTotal: 0,
      deliveryCost: 0,
      requirements: [] as Requirement[],
    };
  }
  const details = order.calculationDetails;
  const requirements: Requirement[] = details.requirements || [];
  const itemsTotal = requirements.reduce((acc, req) => acc + (req.total || 0), 0);
  const subTotal = itemsTotal;
  const deliveryCost = order.totalPrice > subTotal ? order.totalPrice - subTotal : 0;
  return {
    letterheadUrl,
    name: details.customerInfo?.name || order.customerName,
    phone: details.customerInfo?.phone || 'N/A',
    address: details.customerInfo?.address || 'N/A',
    loadLocation: details.customerInfo?.loadLocation || '',
    loadSize: details.customerInfo?.loadSize || '',
    details: order.id,
    date: order.date,
    total: order.totalPrice ?? 0,
    subTotal,
    deliveryCost,
    requirements,
  };
}

function CustomersPageInner() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [cards, setCards] = useState<CustomerCard[]>([]);
  const [reps, setReps] = useState<Representative[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [fetchedOrders, fetchedJobs, fetchedReps, fetchedActivity, meta] = await Promise.all([
        getOrders().catch(() => [] as Order[]),
        getRepresentativeJobs().catch(() => [] as SiteVisitJob[]),
        getRepresentatives().catch(() => [] as Representative[]),
        getRepActivity().catch(() => [] as RepActivity[]),
        getCustomerCardMeta().catch(() => ({} as Record<string, CustomerCardMeta>)),
      ]);
      setReps(fetchedReps);
      setCards(buildCustomerCards(fetchedOrders, fetchedJobs, meta, fetchedActivity, { includeAudit: true }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    const key = searchParams?.get('key');
    if (key) setSelectedKey(key);
  }, [searchParams]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '')),
    );
  }, [cards, query]);

  const selected = cards.find(c => c.key === selectedKey) || null;

  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB');
  };
  const fmtDateTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  };

  const handleAssign = async (repId: string) => {
    if (!selected) return;
    const rep = reps.find(r => r.id === repId);
    setSavingMeta(true);
    try {
      const res = await saveCustomerCardMeta(
        {
          key: selected.key,
          name: selected.name,
          phone: selected.phone,
          assignedRepresentativeId: rep ? rep.id : undefined,
          assignedRepresentativeName: rep ? rep.nameEn : undefined,
          hiddenFromReps: selected.hiddenFromReps,
        },
        {
          by: 'سر (ایڈمن)',
          action: rep ? 'کارڈ دوسرے نمائندے کو دیا' : 'نمائندے سے کارڈ واپس لیا',
          detail: rep ? `اب یہ کارڈ ${rep.nameEn} (${rep.phone}) کو دکھے گا۔` : 'کارڈ اب کسی نمائندے کو تفویض نہیں۔',
        },
      );
      if (res.success) {
        toast({ title: 'کارڈ اپڈیٹ ہو گیا', description: rep ? `اب یہ کارڈ ${rep.nameEn} کو دکھے گا۔` : 'تفویض ہٹا دی گئی۔' });
        await loadAll();
      }
    } finally {
      setSavingMeta(false);
    }
  };

  const handleHideToggle = async (hidden: boolean) => {
    if (!selected) return;
    setSavingMeta(true);
    try {
      const res = await saveCustomerCardMeta(
        {
          key: selected.key,
          name: selected.name,
          phone: selected.phone,
          assignedRepresentativeId: selected.assignedRepresentativeId,
          assignedRepresentativeName: selected.assignedRepresentativeName,
          hiddenFromReps: hidden,
        },
        {
          by: 'سر (ایڈمن)',
          action: hidden ? 'کارڈ نمائندوں سے چھپایا' : 'کارڈ نمائندوں کو دکھایا',
          detail: hidden
            ? 'اب یہ کارڈ صرف اسی نمائندے کو دکھے گا جو کسٹمر لے کر آیا تھا۔'
            : 'اب یہ کارڈ تفویض شدہ نمائندے کو دکھے گا۔',
        },
      );
      if (res.success) {
        toast({ title: hidden ? 'کارڈ چھپا دیا گیا' : 'کارڈ دکھا دیا گیا' });
        await loadAll();
      }
    } finally {
      setSavingMeta(false);
    }
  };

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-8">
      <div>
        <h1 className="font-headline text-2xl font-bold md:text-3xl flex items-center gap-2">
          <IdCard className="w-7 h-7 text-amber-600" />
          کسٹمر کارڈ (Customer Cards)
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          ہر کسٹمر کا ایک کارڈ — ایپ، نمائندے اور ایڈمن کے سب آرڈر ایک ہی جگہ، ہر آرڈر کے ساتھ لکھا ہے کہ کس نے کیا۔
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="کسٹمر کا نام یا فون نمبر لکھیں…"
          className="pl-9"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5 items-start">
        {/* Card list */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">تمام کسٹمر ({filtered.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">لوڈ ہو رہا ہے…</p>
            ) : filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground">کوئی کسٹمر نہیں ملا۔</p>
            ) : (
              <ul className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
                {filtered.map(c => (
                  <li key={c.key}>
                    <button
                      type="button"
                      onClick={() => setSelectedKey(c.key)}
                      className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                        selectedKey === c.key ? 'border-amber-500 bg-amber-500/10' : 'hover:bg-muted/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{c.name}</span>
                        {c.hiddenFromReps && (
                          <Badge variant="outline" className="bg-slate-500/15 text-slate-600 border-slate-500/30">
                            <EyeOff className="w-3 h-3 mr-1" /> چھپا ہوا
                          </Badge>
                        )}
                        <span className="ml-auto text-xs tabular-nums">{c.totalOrders} آرڈر</span>
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums mt-0.5">
                        {c.phone || 'فون نہیں'} · PKR {(c.totalSpent || 0).toLocaleString()} · {fmtDate(c.lastDate)}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {c.sources.map(s => (
                          <Badge key={s} variant="outline" className={SOURCE_BADGE_CLASS[s]}>{SOURCE_LABELS[s].ur}</Badge>
                        ))}
                        {c.assignedRepresentativeName && (
                          <Badge variant="outline">نمائندہ: {c.assignedRepresentativeName}</Badge>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Card detail */}
        <div className="lg:col-span-3 space-y-4">
          {!selected ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                بائیں طرف سے کسی کسٹمر کا کارڈ کھولیں — اس کے سب آرڈر، بل، چالان اور آڈٹ یہیں دکھے گا۔
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    {selected.name}
                    {selected.hiddenFromReps && (
                      <Badge variant="outline" className="bg-slate-500/15 text-slate-600 border-slate-500/30">
                        <EyeOff className="w-3 h-3 mr-1" /> نمائندوں سے چھپا ہوا
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription>
                    {selected.phone || 'فون نہیں'} {selected.address ? `· ${selected.address}` : ''} {selected.city ? `· ${selected.city}` : ''}
                    <br />
                    {selected.totalOrders} آرڈر · کل رقم PKR {(selected.totalSpent || 0).toLocaleString()} · آخری آرڈر {fmtDate(selected.lastDate)}
                    {selected.broughtByRepresentativeName && (
                      <><br />کسٹمر لے کر آیا: {selected.broughtByRepresentativeName}</>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Assign + hide (Sir only) */}
                  <div className="grid gap-3 sm:grid-cols-2 rounded-lg border p-3 bg-muted/30">
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4" /> کارڈ کس نمائندے کو دیں (Assign)
                      </Label>
                      <Select
                        value={selected.assignedRepresentativeId || 'none'}
                        onValueChange={v => handleAssign(v === 'none' ? '' : v)}
                        disabled={savingMeta}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="نمائندہ چنیں…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">کسی کو نہیں — صرف ایڈمن</SelectItem>
                          {reps.filter(r => r.isActive).map(r => (
                            <SelectItem key={r.id} value={r.id}>{r.nameEn} — {r.phone}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        جس نمائندے کو دیں گے، کارڈ اس کے پاس پوری تفصیل کے ساتھ کھل جائے گا۔
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        <EyeOff className="w-4 h-4" /> نمائندوں سے چھپائیں (Hide)
                      </Label>
                      <div className="flex items-center gap-2 pt-1">
                        <Switch
                          checked={selected.hiddenFromReps}
                          onCheckedChange={handleHideToggle}
                          disabled={savingMeta}
                        />
                        <span className="text-xs">
                          {selected.hiddenFromReps
                            ? 'چھپا ہوا — صرف وہ نمائندہ دیکھے گا جو کسٹمر لے کر آیا تھا۔'
                            : 'سب کو دکھے گا (تفویض شدہ نمائندے کو)۔'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Orders + bills + challans */}
                  <div>
                    <h3 className="font-bold text-sm mb-2">اس کسٹمر کے آرڈر، بل اور چالان</h3>
                    {selected.entries.length === 0 ? (
                      <p className="text-sm text-muted-foreground">اس کارڈ میں ابھی کوئی آرڈر نہیں۔</p>
                    ) : (
                      <ul className="space-y-2">
                        {selected.entries.map(e => (
                          <li key={`${e.kind}-${e.id}`} className="rounded-lg border p-3 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold">{e.marbleName}</span>
                              <Badge variant="outline" className={SOURCE_BADGE_CLASS[e.source]}>{SOURCE_LABELS[e.source].ur}</Badge>
                              {e.representativeName && <span className="text-xs text-muted-foreground">({e.representativeName})</span>}
                              <span className="ml-auto tabular-nums font-semibold">PKR {(e.totalPrice || 0).toLocaleString()}</span>
                              <span className="text-xs text-muted-foreground">{fmtDate(e.date)} · {e.status}</span>
                              {e.kind === 'order' && e.order && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => { setSelectedOrder(e.order!); setIsPreviewOpen(true); }}
                                >
                                  بل / چالان دیکھیں
                                </Button>
                              )}
                            </div>
                            {e.kind === 'rep-job' && e.job && (
                              <div className="text-xs text-muted-foreground mt-1.5">
                                سائٹ بل {e.job.id} · {e.job.grandTotalSqFt} Sq.Ft · {(e.job.siteMeasurements || []).map(s => s.title).join('، ') || 'پیمائش'}
                                {e.linkedOrderId ? ` · آرڈر: ${e.linkedOrderId}` : ' · ابھی آرڈر نہیں بنا'}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* ---- SIR-ONLY AUDIT: profit/loss + activity log ---- */}
              <Card className="border-amber-500/40">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-amber-600" />
                    آڈٹ — صرف سر کے لیے (Audit — Admin Only)
                  </CardTitle>
                  <CardDescription>
                    اس کارڈ پر کیا کمایا، کیا خرچ ہوا، اور کس نے کب کیا کیا — یہ حصہ صرف ایڈمن پینل میں دکھتا ہے، نمائندوں کو نہیں۔
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Profit / loss */}
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                      <p className="text-[11px] font-semibold text-muted-foreground flex items-center justify-center gap-1">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> کمایا (Earned)
                      </p>
                      <p className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        PKR {(selected.earned || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
                      <p className="text-[11px] font-semibold text-muted-foreground flex items-center justify-center gap-1">
                        <TrendingDown className="w-3.5 h-3.5 text-rose-600" /> خرچ / نقصان (Lost)
                      </p>
                      <p className="text-lg font-black text-rose-700 dark:text-rose-400 tabular-nums">
                        PKR {(selected.knownCosts || 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                      <p className="text-[11px] font-semibold text-muted-foreground">منافع (Profit)</p>
                      <p className={`text-lg font-black tabular-nums ${(selected.profit || 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        PKR {(selected.profit || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    خرچ صرف وہ ہے جو ایپ میں درج ہے — ڈیلیوری PKR {(selected.costBreakdown?.delivery || 0).toLocaleString()}،
                    کٹنگ مزدوری PKR {(selected.costBreakdown?.cuttingLabor || 0).toLocaleString()}،
                    ویسٹیج PKR {(selected.costBreakdown?.wastage || 0).toLocaleString()}۔
                    خریداری کی اصل لاگت ایپ میں درج نہیں، اس لیے منافع اسی حساب سے ہے۔
                  </p>

                  {/* Activity log */}
                  <div>
                    <h4 className="font-bold text-sm mb-2 flex items-center gap-1.5">
                      <History className="w-4 h-4" /> اس کارڈ کی پوری تاریخ (Full History)
                    </h4>
                    {selected.auditTrail.length === 0 ? (
                      <p className="text-sm text-muted-foreground">اس کارڈ پر ابھی کوئی ریکارڈ نہیں۔</p>
                    ) : (
                      <ul className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {selected.auditTrail.map(a => (
                          <li key={a.id} className="rounded-lg border p-2.5 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold">{a.action}</span>
                              <span className="text-muted-foreground">— {a.by}</span>
                              <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(a.at)}</span>
                            </div>
                            {a.detail && <p className="text-xs text-muted-foreground mt-0.5">{a.detail}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {selectedOrder && (
        <PreviewDialog
          isOpen={isPreviewOpen}
          setIsOpen={setIsPreviewOpen}
          printData={getPrintData(selectedOrder, config.letterheadUrl)}
        />
      )}
    </main>
  );
}

export default function CustomerCardsPage() {
  return (
    <Suspense fallback={<main className="flex flex-1 flex-col gap-4 p-4 md:p-8"><p className="text-sm text-muted-foreground">لوڈ ہو رہا ہے…</p></main>}>
      <CustomersPageInner />
    </Suspense>
  );
}
