'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Eye,
  CalendarDays,
  MapPin,
  FileText,
  RefreshCw,
  TrendingUp,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { getSearchLogs } from '@/lib/admin-actions';
import {
  getVisitLogs,
  buildSearchRanking,
  buildVisitStats,
  type VisitLog,
  type SearchLogLike,
} from '@/lib/visits-analytics';
import { SearchRankingTable } from '@/components/search-ranking-table';

type RangeKey = 'today' | '7' | '30';
const RANGES: Array<{ key: RangeKey; label: string; days: number }> = [
  { key: 'today', label: 'آج', days: 1 },
  { key: '7', label: 'پچھلے 7 دن', days: 7 },
  { key: '30', label: 'پچھلے 30 دن', days: 30 },
];

export default function VisitorsAnalyticsPage() {
  const [visits, setVisits] = useState<VisitLog[]>([]);
  const [visitsTruncated, setVisitsTruncated] = useState(false);
  const [visitsLimit, setVisitsLimit] = useState(5000);
  const [searches, setSearches] = useState<SearchLogLike[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<RangeKey>('7');
  const { toast } = useToast();

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [v, s] = await Promise.all([getVisitLogs(), getSearchLogs()]);
      setVisits(v.logs);
      setVisitsTruncated(v.truncated);
      setVisitsLimit(v.limit);
      setSearches(s as SearchLogLike[]);
    } catch (e) {
      console.error('Failed to load visitors analytics', e);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to load analytics.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const rangeDays = RANGES.find((r) => r.key === range)?.days || 7;
  const rangeLabel = RANGES.find((r) => r.key === range)?.label || 'پچھلے 7 دن';

  const stats = useMemo(() => buildVisitStats(visits, rangeDays), [visits, rangeDays]);
  const ranking = useMemo(
    () => buildSearchRanking(searches, rangeDays),
    [searches, rangeDays],
  );

  const deviceSplit = useMemo(() => {
    const mobile = visits.filter((v) => v.device === 'mobile').length;
    return { mobile, computer: visits.length - mobile };
  }, [visits]);

  return (
    <div className="space-y-8 p-6 md:p-8 max-w-7xl mx-auto">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-headline text-2xl md:text-3xl font-extrabold tracking-tight">
                Visitors Analytics — وزٹر اور تلاش
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                آج کتنے لوگ آئے، کس شہر سے آئے، کون سا صفحہ دیکھا، اور سب سے زیادہ کیا تلاش کیا۔
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Date filter: Today / 7 days / 30 days */}
          <div className="flex rounded-xl bg-muted/80 p-1 gap-1">
            {RANGES.map((r) => (
              <Button
                key={r.key}
                size="sm"
                variant={range === r.key ? 'default' : 'ghost'}
                onClick={() => setRange(r.key)}
                className="rounded-lg font-semibold text-xs"
              >
                {r.label}
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={fetchAll} disabled={loading} className="gap-2">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* VISITOR CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        <Card className="border-border/80 bg-card shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              آج کے وزٹر
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <>
                <div className="text-3xl font-extrabold">{stats.todayVisitors}</div>
                <p className="text-xs text-muted-foreground mt-2 font-medium">
                  {stats.todayPageViews} صفحے دیکھے گئے
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              کل کے وزٹر
            </CardTitle>
            <CalendarDays className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <>
                <div className="text-3xl font-extrabold">{stats.yesterdayVisitors}</div>
                <p className="text-xs text-muted-foreground mt-2 font-medium">گزشتہ دن کے الگ وزٹر</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              پچھلے 7 دن کے وزٹر
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <>
                <div className="text-3xl font-extrabold">{stats.last7Visitors}</div>
                <p className="text-xs text-muted-foreground mt-2 font-medium">7 دن میں الگ وزٹر</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-amber-500/30 bg-amber-500/5 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-amber-600">
              کل وزٹر (اب تک)
            </CardTitle>
            <Eye className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <>
                <div className="text-3xl font-extrabold text-amber-600">
                  {stats.totalVisitors}
                  {visitsTruncated ? '+' : ''}
                </div>
                <p className="text-xs text-amber-700/80 mt-2 font-medium">
                  {visits.length}
                  {visitsTruncated ? '+' : ''} کل صفحہ وزٹ •{' '}
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="h-3 w-3" /> {deviceSplit.mobile} موبائل
                  </span>{' '}
                  •{' '}
                  <span className="inline-flex items-center gap-1">
                    <Monitor className="h-3 w-3" /> {deviceSplit.computer} کمپیوٹر
                  </span>
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* SEARCH RANKING — most prominent, FULL list, no limit */}
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <SearchRankingTable rows={ranking} rangeLabel={rangeLabel} />
      )}
      {!loading && searches.length > 0 && (
        <p className="text-[11px] text-muted-foreground -mt-4">
          آخری ریکارڈ شدہ تلاش: {new Date(searches[0].timestamp).toLocaleString()} — نئی تلاشیں گاہکوں کے سرچ کرنے پر ہی بڑھیں گی۔
        </p>
      )}
      <p className="text-[11px] text-muted-foreground -mt-4">
        نوٹ: وزٹر گنتی حالیہ {visitsLimit} ریکارڈ تک پڑھتی ہے
        {visitsTruncated ? ' — ریکارڈ اس سے زیادہ ہیں، اس لیے کل تعداد کے ساتھ + لگا ہے' : ''}
        ؛ تلاش کی رینکنگ حالیہ 5,000 تلاشوں پر مبنی ہے۔
      </p>

      {/* TOP PAGES + TOP CITIES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        <Card className="border-border/80 shadow-sm">
          <CardHeader className="bg-muted/30 border-b border-border/60">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              سب سے زیادہ دیکھے گئے صفحے
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              مدت: {rangeLabel} — {stats.rangePageViews} صفحہ وزٹ
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : stats.topPages.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">
                ابھی تک کوئی وزٹ ریکارڈ نہیں ہوا۔ جیسے ہی لوگ ویب سائٹ کھولیں گے، یہاں دکھنے لگے گا۔
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {stats.topPages.slice(0, 20).map((p, i) => (
                  <div key={p.path} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-7 w-7 rounded-full bg-muted font-bold flex items-center justify-center text-xs shrink-0">
                        {i + 1}
                      </span>
                      <span className="font-semibold text-sm truncate">{p.path}</span>
                    </div>
                    <Badge variant="outline" className="shrink-0 font-bold">
                      {p.views} وزٹ
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-sm">
          <CardHeader className="bg-muted/30 border-b border-border/60">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" />
              سب سے زیادہ وزٹ والے شہر / علاقے
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              مدت: {rangeLabel} — شہر IP سے اندازاً معلوم ہوتا ہے، مکمل پتہ یا IP محفوظ نہیں ہوتا۔
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : stats.topCities.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">
                ابھی تک کوئی وزٹ ریکارڈ نہیں ہوا۔
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {stats.topCities.slice(0, 20).map((c, i) => (
                  <div key={`${c.city}-${c.region}-${c.country}`} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-7 w-7 rounded-full bg-muted font-bold flex items-center justify-center text-xs shrink-0">
                        {i + 1}
                      </span>
                      <span className="font-semibold text-sm truncate">
                        {c.city}
                        <span className="text-muted-foreground font-normal">
                          {' — '}
                          {c.region ? `${c.region}, ` : ''}
                          {c.country}
                        </span>
                      </span>
                    </div>
                    <Badge variant="outline" className="shrink-0 font-bold">
                      {c.visits} وزٹ
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
