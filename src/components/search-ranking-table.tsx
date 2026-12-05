'use client';

import React, { useMemo, useState } from 'react';
import { Search, Mic, Type, AlertCircle, CheckCircle2, Trophy } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import type { SearchRankRow } from '@/lib/visits-analytics';

// Full search ranking — rank 1 = most searched, then 2, 3, 4 ... to the
// very last search. NO Top-10 cut, NO limit: Sir wants the whole list so
// he can see what people search most and offer that (or its alternative).
export function SearchRankingTable({
  rows,
  rangeLabel,
}: {
  rows: SearchRankRow[];
  rangeLabel?: string;
}) {
  const [filter, setFilter] = useState('');

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return rows;
    return rows.filter((r) => r.displayTerm.toLowerCase().includes(f));
  }, [rows, filter]);

  const unmetCount = rows.filter((r) => !r.found).length;

  return (
    <Card className="border-amber-500/30 shadow-sm">
      <CardHeader className="bg-amber-500/5 border-b border-amber-500/20">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              Search Ranking — مکمل فہرست (سب سے زیادہ تلاش سب سے اوپر)
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              نمبر 1 = سب سے زیادہ تلاش ہونے والی چیز، پھر نمبر 2، 3، 4… آخر تک — کوئی حد نہیں۔
              {rangeLabel ? ` مدت: ${rangeLabel}۔` : ''}
              {unmetCount > 0
                ? ` ${unmetCount} چیزیں ایسی ہیں جو تلاش ہوئیں مگر ملیں نہیں — یہ وہ چیزیں ہیں جو لوگ مانگ رہے ہیں۔`
                : ''}
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="رینکنگ میں تلاش کریں…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="pl-8 h-8 text-xs rounded-lg"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">
            <Search className="h-10 w-10 mx-auto text-muted-foreground/40 mb-2" />
            <p className="text-sm font-semibold">ابھی تک کوئی تلاش ریکارڈ نہیں ہوئی۔</p>
            <p className="text-xs mt-1">جب گاہک ویب سائٹ پر کچھ تلاش کریں گے، تو وہ یہاں رینکنگ میں آ جائے گا۔</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 border-b border-border/60 text-muted-foreground font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">نمبر</th>
                  <th className="py-3 px-4">تلاش کی گئی چیز</th>
                  <th className="py-3 px-4">کل کتنی بار</th>
                  <th className="py-3 px-4">آج</th>
                  <th className="py-3 px-4">پچھلے 7 دن</th>
                  <th className="py-3 px-4">اس مدت میں</th>
                  <th className="py-3 px-4">ملا یا نہیں</th>
                  <th className="py-3 px-4">آواز / لکھا</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {shown.map((row) => (
                  <tr
                    key={row.term}
                    className={
                      !row.found
                        ? 'bg-amber-500/10 hover:bg-amber-500/15 transition-colors'
                        : 'hover:bg-muted/30 transition-colors'
                    }
                  >
                    <td className="py-3 px-4">
                      <span
                        className={
                          row.rank <= 3
                            ? 'h-8 w-8 rounded-full bg-amber-500 text-slate-950 font-extrabold flex items-center justify-center text-sm'
                            : 'h-8 w-8 rounded-full bg-muted text-foreground font-bold flex items-center justify-center text-sm'
                        }
                      >
                        {row.rank}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-foreground capitalize text-sm">
                      {row.displayTerm}
                      {!row.found && (
                        <span className="block text-[11px] font-semibold text-amber-700 mt-0.5">
                          لوگ مانگ رہے ہیں — ابھی دستیاب نہیں
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-extrabold text-base">{row.total}</td>
                    <td className="py-3 px-4 font-semibold">{row.today}</td>
                    <td className="py-3 px-4 font-semibold">{row.last7}</td>
                    <td className="py-3 px-4 font-semibold">{row.rangeCount}</td>
                    <td className="py-3 px-4">
                      {row.found ? (
                        <Badge className="bg-emerald-600 text-white gap-1 font-medium">
                          <CheckCircle2 className="h-3 w-3" /> ملا
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-500 text-slate-950 gap-1 font-semibold">
                          <AlertCircle className="h-3 w-3" /> نہیں ملا
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 px-4 text-muted-foreground">
                      <span className="flex items-center gap-2 flex-wrap">
                        {row.voiceCount > 0 && (
                          <span className="flex items-center gap-1 text-amber-600 font-medium">
                            <Mic className="h-3 w-3" /> {row.voiceCount}
                          </span>
                        )}
                        {row.textCount > 0 && (
                          <span className="flex items-center gap-1 font-medium">
                            <Type className="h-3 w-3" /> {row.textCount}
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && (
              <div className="p-8 text-center text-muted-foreground text-sm">
                اس لفظ سے کوئی تلاش نہیں ملی۔
              </div>
            )}
            <p className="px-4 py-3 text-[11px] text-muted-foreground border-t border-border/60">
              کل {rows.length} الگ چیزیں تلاش ہوئیں — پوری فہرست اوپر ہے، کوئی چیز چھپائی نہیں گئی۔
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
