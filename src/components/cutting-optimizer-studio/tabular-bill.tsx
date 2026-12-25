'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Layers,
  Minus,
  Plus,
  Printer,
  Scissors,
  Send,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import type {
  BillAdjustments,
  BillRow,
  CutPartInput,
  OptimizationSummary,
  StockSlabConfig,
  UnitType,
} from './types';
import { formatDim, toSqFt } from './optimizer-engine';

interface TabularBillProps {
  portalMode: 'admin' | 'supplier';
  businessName: string;
  businessPhone?: string;
  rows: BillRow[];
  setRows: React.Dispatch<React.SetStateAction<BillRow[]>>;
  adjustments: BillAdjustments;
  setAdjustments: React.Dispatch<React.SetStateAction<BillAdjustments>>;
  slabConfig: StockSlabConfig;
  parts: CutPartInput[];
  summary: OptimizationSummary;
  unit: UnitType;
  onSendToManualOrder?: (payload: {
    materialName: string;
    lotId: string;
    unit: UnitType;
    slabConfig: StockSlabConfig;
    parts: CutPartInput[];
    summary: OptimizationSummary;
  }) => void;
}

export function TabularBill({
  portalMode,
  businessName,
  businessPhone,
  rows,
  setRows,
  adjustments,
  setAdjustments,
  slabConfig,
  parts,
  summary,
  unit,
  onSendToManualOrder,
}: TabularBillProps) {
  const { toast } = useToast();
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('INV-00001');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setInvoiceNo(`INV-${Date.now().toString().slice(-5)}`);
    setInvoiceDate(new Date().toISOString().slice(0, 10));
  }, []);

  const calcRowTotal = (row: BillRow) => {
    const base = (Number(row.areaSqFt) || 0) * (Number(row.ratePerSqFt) || 0);
    return Math.round(base + (Number(row.rowAdjustment) || 0));
  };

  const totals = useMemo(() => {
    const subtotal = rows.reduce((sum, r) => sum + calcRowTotal(r), 0);
    const totalSqFt = rows.reduce((sum, r) => sum + (Number(r.areaSqFt) || 0), 0);
    const totalQty = rows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);

    const discountPKR =
      adjustments.discountType === 'percent'
        ? Math.round((subtotal * Math.max(0, Number(adjustments.discountValue) || 0)) / 100)
        : Math.round(Math.max(0, Number(adjustments.discountValue) || 0));

    const extras =
      (Number(adjustments.cuttingCharges) || 0) +
      (Number(adjustments.polishMoldingCharges) || 0) +
      (Number(adjustments.loadingTransportCharges) || 0);

    const manualAdj = Math.round(Number(adjustments.manualAdjustmentAmount) || 0);
    const grandTotal = Math.max(0, Math.round(subtotal - discountPKR + extras + manualAdj));
    const advance = Math.max(0, Math.round(Number(adjustments.advancePaid) || 0));
    const balanceDue = grandTotal - advance;

    return {
      subtotal,
      totalSqFt,
      totalQty,
      discountPKR,
      extras,
      manualAdj,
      grandTotal,
      advance,
      balanceDue,
    };
  }, [rows, adjustments]);

  const handleAddRow = (preset?: Partial<BillRow>) => {
    setRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        description: preset?.description ?? 'نیا آئٹم / Custom Item',
        dimensions: preset?.dimensions ?? '-',
        quantity: preset?.quantity ?? 1,
        areaSqFt: preset?.areaSqFt ?? 1,
        ratePerSqFt: preset?.ratePerSqFt ?? (slabConfig.ratePerSqFt || 0),
        rowAdjustment: preset?.rowAdjustment ?? 0,
        source: preset?.source ?? 'manual',
      },
    ]);
  };

  const handleUpdateRow = (id: string, patch: Partial<BillRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDeleteRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleImportFullSlabs = () => {
    if (summary.totalSlabsUsed <= 0) {
      toast({
        variant: 'destructive',
        title: 'پہلے سلیب کٹنگ بنائیں',
        description: 'کٹنگ ٹیب میں سلیب سائز اور کم از کم ایک پیس درج کریں۔',
      });
      return;
    }
    const row: BillRow = {
      id: `slab-bill-${Date.now()}`,
      description: `${slabConfig.materialName || 'Marble Slab'} (مکمل سلیبز — ${summary.totalSlabsUsed} Slabs)`,
      dimensions: `${formatDim(slabConfig.length)}×${formatDim(slabConfig.width)} ${unit} (Yield ${summary.overallYieldPercent.toFixed(0)}%)`,
      quantity: summary.totalSlabsUsed,
      areaSqFt: Number(summary.totalSlabAreaSqFt.toFixed(2)),
      ratePerSqFt: slabConfig.ratePerSqFt || 0,
      rowAdjustment: 0,
      source: 'optimizer',
    };
    setRows((prev) => [...prev, row]);
    toast({
      title: 'مکمل سلیبز بل میں شامل ہو گئیں',
      description: `${summary.totalSlabsUsed} سلیبز (${summary.totalSlabAreaSqFt.toFixed(1)} sq.ft)`,
    });
  };

  const handleImportCutPieces = () => {
    const validParts = parts.filter((p) => p.length > 0 && p.width > 0 && p.quantity > 0);
    if (validParts.length === 0) {
      toast({
        variant: 'destructive',
        title: 'کوئی کٹ پیس موجود نہیں',
        description: 'پہلے کٹنگ لسٹ میں پیسز شامل کریں۔',
      });
      return;
    }
    const rate = slabConfig.ratePerSqFt || 0;
    const newRows: BillRow[] = validParts.map((p, idx) => {
      const area = Number(toSqFt(p.length * p.width * p.quantity, unit).toFixed(2));
      return {
        id: `piece-bill-${Date.now()}-${idx}`,
        description: `${slabConfig.materialName ? `${slabConfig.materialName} — ` : ''}${p.label}`,
        dimensions: `${formatDim(p.length)}×${formatDim(p.width)} ${unit}`,
        quantity: p.quantity,
        areaSqFt: area,
        ratePerSqFt: rate,
        rowAdjustment: 0,
        source: 'optimizer',
      };
    });
    setRows((prev) => [...prev, ...newRows]);
    toast({
      title: `${newRows.length} کٹ پیس لائنز بل میں شامل ہو گئیں`,
    });
  };

  const buildPlainBillText = () => {
    const lines: string[] = [];
    lines.push(`*${businessName} — BILL / QUOTATION*`);
    lines.push(`Invoice: ${invoiceNo} | Date: ${invoiceDate}`);
    if (customerName.trim()) lines.push(`Customer: ${customerName.trim()}${customerPhone ? ` (${customerPhone})` : ''}`);
    if (customerCity.trim()) lines.push(`Site/City: ${customerCity.trim()}`);
    lines.push('--------------------------------');
    rows.forEach((r, idx) => {
      const total = calcRowTotal(r);
      const adjText = r.rowAdjustment !== 0 ? ` [Adj: ${r.rowAdjustment > 0 ? '+' : ''}${r.rowAdjustment}]` : '';
      lines.push(
        `${idx + 1}. ${r.description} | ${r.dimensions} | Qty: ${r.quantity} | ${r.areaSqFt} sq.ft × ${r.ratePerSqFt}${adjText} = PKR ${total.toLocaleString('en-US')}`
      );
    });
    lines.push('--------------------------------');
    lines.push(`Subtotal: PKR ${totals.subtotal.toLocaleString('en-US')}`);
    if (totals.discountPKR > 0) {
      lines.push(
        `Discount${adjustments.discountType === 'percent' ? ` (${adjustments.discountValue}%)` : ''}: -PKR ${totals.discountPKR.toLocaleString('en-US')}`
      );
    }
    if (adjustments.cuttingCharges > 0) lines.push(`Cutting Charges: +PKR ${adjustments.cuttingCharges.toLocaleString('en-US')}`);
    if (adjustments.polishMoldingCharges > 0) lines.push(`Polish / Gola: +PKR ${adjustments.polishMoldingCharges.toLocaleString('en-US')}`);
    if (adjustments.loadingTransportCharges > 0) lines.push(`Loading / Transport: +PKR ${adjustments.loadingTransportCharges.toLocaleString('en-US')}`);
    if (totals.manualAdj !== 0) {
      lines.push(
        `${adjustments.manualAdjustmentLabel || 'Manual Adjustment'}: ${totals.manualAdj > 0 ? '+' : ''}PKR ${totals.manualAdj.toLocaleString('en-US')}`
      );
    }
    lines.push(`*GRAND TOTAL: PKR ${totals.grandTotal.toLocaleString('en-US')}*`);
    if (totals.advance > 0) {
      lines.push(`Advance Paid: PKR ${totals.advance.toLocaleString('en-US')}`);
      lines.push(`*Balance Due: PKR ${totals.balanceDue.toLocaleString('en-US')}*`);
    }
    if (notes.trim()) lines.push(`Notes: ${notes.trim()}`);
    return lines.join('\n');
  };

  const handleCopyBill = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainBillText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: 'مکمل بل کاپی ہو گیا' });
    } catch {
      toast({ variant: 'destructive', title: 'کاپی نہیں ہو سکا' });
    }
  };

  const handlePrintInvoice = () => {
    if (typeof document === 'undefined') return;
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = rows
      .map(
        (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${esc(r.description)}</td>
        <td>${esc(r.dimensions)}</td>
        <td style="text-align:right;">${r.quantity}</td>
        <td style="text-align:right;">${Number(r.areaSqFt || 0).toFixed(2)}</td>
        <td style="text-align:right;">${Number(r.ratePerSqFt || 0).toLocaleString('en-US')}</td>
        <td style="text-align:right;">${r.rowAdjustment ? (r.rowAdjustment > 0 ? '+' : '') + r.rowAdjustment.toLocaleString('en-US') : '-'}</td>
        <td style="text-align:right;font-weight:700;">${calcRowTotal(r).toLocaleString('en-US')}</td>
      </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(businessName)} — ${esc(invoiceNo)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; font-size: 12px; }
    .hdr { display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:12px; margin-bottom:16px; }
    h1 { margin:0; font-size:20px; }
    .meta { font-size:11px; color:#475569; margin-top:4px; }
    table { width:100%; border-collapse:collapse; margin-top:12px; }
    th, td { border:1px solid #cbd5e1; padding:7px 8px; }
    th { background:#f1f5f9; text-align:left; font-size:11px; }
    .summary { margin-top:16px; margin-left:auto; width:320px; border-collapse:collapse; }
    .summary td { border:1px solid #cbd5e1; padding:6px 10px; }
    .grand { background:#0f172a; color:#fff; font-weight:700; font-size:14px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>${esc(businessName)}</h1>
      <div class="meta">${portalMode === 'supplier' ? 'Supplier Factory Bill' : 'Stone Expert Official Bill / Quotation'}${businessPhone ? ' · ' + esc(businessPhone) : ''}</div>
    </div>
    <div style="text-align:right;">
      <div><strong>Invoice #:</strong> ${esc(invoiceNo)}</div>
      <div><strong>Date:</strong> ${esc(invoiceDate)}</div>
    </div>
  </div>
  ${
    customerName || customerPhone || customerCity
      ? `<div style="margin-bottom:12px;">
          <strong>Customer / Party:</strong> ${esc(customerName || '-')}
          ${customerPhone ? ` &nbsp;|&nbsp; <strong>Phone:</strong> ${esc(customerPhone)}` : ''}
          ${customerCity ? ` &nbsp;|&nbsp; <strong>Site/City:</strong> ${esc(customerCity)}` : ''}
        </div>`
      : ''
  }
  <table>
    <thead>
      <tr>
        <th style="width:32px;text-align:center;">#</th>
        <th>Item Description</th>
        <th>Size</th>
        <th style="text-align:right;">Qty</th>
        <th style="text-align:right;">Sq.Ft</th>
        <th style="text-align:right;">Rate (PKR)</th>
        <th style="text-align:right;">Adj (+/-)</th>
        <th style="text-align:right;">Total (PKR)</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="8" style="text-align:center;">No items</td></tr>'}</tbody>
  </table>
  <table class="summary">
    <tr><td>Subtotal (${totals.totalSqFt.toFixed(2)} sq.ft)</td><td style="text-align:right;">PKR ${totals.subtotal.toLocaleString('en-US')}</td></tr>
    ${totals.discountPKR > 0 ? `<tr><td>Discount</td><td style="text-align:right;">-PKR ${totals.discountPKR.toLocaleString('en-US')}</td></tr>` : ''}
    ${adjustments.cuttingCharges > 0 ? `<tr><td>Cutting Charges</td><td style="text-align:right;">+PKR ${adjustments.cuttingCharges.toLocaleString('en-US')}</td></tr>` : ''}
    ${adjustments.polishMoldingCharges > 0 ? `<tr><td>Polish / Gola / Molding</td><td style="text-align:right;">+PKR ${adjustments.polishMoldingCharges.toLocaleString('en-US')}</td></tr>` : ''}
    ${adjustments.loadingTransportCharges > 0 ? `<tr><td>Loading &amp; Transport</td><td style="text-align:right;">+PKR ${adjustments.loadingTransportCharges.toLocaleString('en-US')}</td></tr>` : ''}
    ${totals.manualAdj !== 0 ? `<tr><td>${esc(adjustments.manualAdjustmentLabel || 'Manual Adjustment')}</td><td style="text-align:right;">${totals.manualAdj > 0 ? '+' : ''}PKR ${totals.manualAdj.toLocaleString('en-US')}</td></tr>` : ''}
    <tr class="grand"><td>Grand Total</td><td style="text-align:right;">PKR ${totals.grandTotal.toLocaleString('en-US')}</td></tr>
    ${totals.advance > 0 ? `<tr><td>Advance Paid</td><td style="text-align:right;">PKR ${totals.advance.toLocaleString('en-US')}</td></tr><tr><td><strong>Balance Due</strong></td><td style="text-align:right;"><strong>PKR ${totals.balanceDue.toLocaleString('en-US')}</strong></td></tr>` : ''}
  </table>
  ${notes ? `<p style="margin-top:14px;"><strong>Notes:</strong> ${esc(notes)}</p>` : ''}
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      }, 150);
    }
  };

  const whatsappHref = useMemo(() => {
    const cleanPhone = customerPhone.replace(/[^0-9]/g, '');
    const phonePath = cleanPhone
      ? cleanPhone.startsWith('0')
        ? `92${cleanPhone.slice(1)}`
        : cleanPhone
      : '';
    return `https://wa.me/${phonePath}?text=${encodeURIComponent(buildPlainBillText())}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, adjustments, customerName, customerPhone, customerCity, invoiceNo, invoiceDate, notes, totals]);

  return (
    <div className="w-full max-w-full min-w-0 space-y-4">
      {/* Top Bar: Party Info + Import Buttons */}
      <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              ٹیبل بل اور مینوئل کمی بیشی (Editable Tabular Bill)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              ہر خانے میں ریٹ، رقبہ یا کمی بیشی براہِ راست تبدیل کریں — نیچے کل بل خودکار اپڈیٹ ہوگا۔
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleImportFullSlabs}
              className="h-8 text-xs font-bold gap-1.5 whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5 text-amber-500" />
              <span>سلیبز بل میں لائیں</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleImportCutPieces}
              className="h-8 text-xs font-bold gap-1.5 whitespace-nowrap"
            >
              <Scissors className="h-3.5 w-3.5 text-sky-500" />
              <span>کٹ پیسز لائیں</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => handleAddRow()}
              className="h-8 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 gap-1 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>نئی لائن</span>
            </Button>
          </div>
        </div>

        {/* Customer & Invoice Info */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div>
            <Label className="text-[11px] text-muted-foreground">کسٹمر / پارٹی کا نام</Label>
            <Input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="مثلاً حاجی طارق"
              className="h-8 text-xs mt-0.5"
            />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">فون / واٹس ایپ</Label>
            <Input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="0300-1234567"
              className="h-8 text-xs font-mono mt-0.5"
            />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">سائٹ / شہر</Label>
            <Input
              value={customerCity}
              onChange={(e) => setCustomerCity(e.target.value)}
              placeholder="اسلام آباد / راولپنڈی"
              className="h-8 text-xs mt-0.5"
            />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">بل نمبر (Invoice #)</Label>
            <Input
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              className="h-8 text-xs font-mono mt-0.5"
            />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">تاریخ (Date)</Label>
            <Input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="h-8 text-xs font-mono mt-0.5"
            />
          </div>
        </div>
      </div>

      {/* Main Editable Table (strictly horizontal-scroll contained inside box) */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-xs">
            <thead>
              <tr className="bg-muted/60 border-b border-border text-muted-foreground">
                <th className="py-2.5 px-2 text-center w-9 font-bold">#</th>
                <th className="py-2.5 px-2 text-left font-bold min-w-[180px]">
                  تفصیل / Item Description
                </th>
                <th className="py-2.5 px-2 text-left font-bold w-[125px]">سائز / Size</th>
                <th className="py-2.5 px-2 text-right font-bold w-[68px]">تعداد</th>
                <th className="py-2.5 px-2 text-right font-bold w-[86px]">رقبہ (Sq.Ft)</th>
                <th className="py-2.5 px-2 text-right font-bold w-[92px]">ریٹ (PKR)</th>
                <th className="py-2.5 px-2 text-right font-bold w-[96px]">کمی بیشی (+/-)</th>
                <th className="py-2.5 px-2 text-right font-bold w-[108px]">کل (PKR)</th>
                <th className="py-2.5 px-2 text-center w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-muted-foreground">
                    <p className="text-xs font-medium mb-2">
                      بل ٹیبل ابھی خالی ہے — اوپر سے &quot;سلیبز بل میں لائیں&quot;، &quot;کٹ پیسز لائیں&quot; یا &quot;نئی لائن&quot; دبائیں۔
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleImportFullSlabs}
                        className="h-8 text-xs font-bold"
                      >
                        سلیبز شامل کریں
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleAddRow()}
                        className="h-8 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950"
                      >
                        + نئی لائن شامل کریں
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const lineTotal = calcRowTotal(row);
                  return (
                    <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-1.5 px-2 text-center font-mono tabular-nums text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          value={row.description}
                          onChange={(e) => handleUpdateRow(row.id, { description: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          value={row.dimensions}
                          onChange={(e) => handleUpdateRow(row.id, { dimensions: e.target.value })}
                          className="h-8 text-xs font-mono"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          min={0}
                          value={row.quantity}
                          onChange={(e) =>
                            handleUpdateRow(row.id, { quantity: Number(e.target.value) || 0 })
                          }
                          className="h-8 text-xs text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.areaSqFt}
                          onChange={(e) =>
                            handleUpdateRow(row.id, { areaSqFt: Number(e.target.value) || 0 })
                          }
                          className="h-8 text-xs text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          min={0}
                          value={row.ratePerSqFt}
                          onChange={(e) =>
                            handleUpdateRow(row.id, { ratePerSqFt: Number(e.target.value) || 0 })
                          }
                          className="h-8 text-xs text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          value={row.rowAdjustment}
                          onChange={(e) =>
                            handleUpdateRow(row.id, { rowAdjustment: Number(e.target.value) || 0 })
                          }
                          placeholder="0"
                          title="اس لائن پر دستی کمی (-) یا بیشی (+)"
                          className={`h-8 text-xs text-right font-mono tabular-nums ${
                            row.rowAdjustment > 0
                              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                              : row.rowAdjustment < 0
                              ? 'text-rose-600 dark:text-rose-400 font-bold'
                              : ''
                          }`}
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-foreground">
                        {lineTotal.toLocaleString('en-US')}
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.id)}
                          className="p-1.5 rounded hover:bg-rose-500/15 text-muted-foreground hover:text-rose-500 transition-colors"
                          title="Delete row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-muted/40 border-t border-border font-bold">
                  <td colSpan={3} className="py-2 px-3 text-right text-muted-foreground">
                    ٹوٹل (Total)
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">{totals.totalQty}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">
                    {totals.totalSqFt.toFixed(2)}
                  </td>
                  <td colSpan={2} className="py-2 px-2 text-right text-muted-foreground">
                    سب ٹوٹل (Subtotal)
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-foreground">
                    PKR {totals.subtotal.toLocaleString('en-US')}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Quick Extra Row Shortcuts */}
        <div className="px-3 py-2 bg-muted/20 border-t border-border flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-muted-foreground font-semibold">فوری اضافہ:</span>
          {[
            { label: 'گولہ / پالش', desc: 'Edge Gola & Polishing (گولہ / پالش)', rate: 120 },
            { label: 'سنک کٹنگ', desc: 'Sink / Stove Cutout (سنک کٹنگ)', rate: 1500 },
            { label: 'اسکرٹنگ', desc: 'Wall Skirting 4" (اسکرٹنگ)', rate: 150 },
            { label: 'کرایہ / لوڈنگ', desc: 'Loading & Delivery (کرایہ / لوڈنگ)', rate: 3000 },
          ].map((quick) => (
            <button
              key={quick.label}
              type="button"
              onClick={() =>
                handleAddRow({
                  description: quick.desc,
                  dimensions: 'Job / Rft',
                  quantity: 1,
                  areaSqFt: 1,
                  ratePerSqFt: quick.rate,
                  source: 'manual',
                })
              }
              className="px-2 py-1 rounded-md border border-border bg-card hover:border-amber-500/60 text-foreground font-medium transition-colors cursor-pointer"
            >
              + {quick.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Grid: Manual Adjustments (کمی بیشی) + Final Totals & Export */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT: Manual Adjustments (کمی بیشی) */}
        <div className="lg:col-span-7 rounded-xl border border-border bg-card p-3.5 space-y-3">
          <h4 className="text-xs font-bold text-foreground">
            بل میں مینوئل کمی بیشی اور اضافی چارجز (Manual Adjustments)
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Discount with PKR / % Toggle */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] text-muted-foreground">رعایت / ڈسکاؤنٹ (Discount)</Label>
                <div className="inline-flex rounded-md border border-border overflow-hidden text-[10px]">
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, discountType: 'pkr' }))}
                    className={`px-2 py-0.5 font-bold cursor-pointer ${
                      adjustments.discountType === 'pkr'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-muted/40 text-muted-foreground'
                    }`}
                  >
                    PKR
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, discountType: 'percent' }))}
                    className={`px-2 py-0.5 font-bold cursor-pointer ${
                      adjustments.discountType === 'percent'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-muted/40 text-muted-foreground'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
              <Input
                type="number"
                min={0}
                value={adjustments.discountValue || ''}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, discountValue: Number(e.target.value) || 0 }))
                }
                placeholder="0"
                className="h-8 text-xs font-mono tabular-nums"
              />
            </div>

            {/* Cutting Charges */}
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">کٹنگ چارجز (Cutting PKR)</Label>
              <Input
                type="number"
                min={0}
                value={adjustments.cuttingCharges || ''}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, cuttingCharges: Number(e.target.value) || 0 }))
                }
                placeholder="0"
                className="h-8 text-xs font-mono tabular-nums"
              />
            </div>

            {/* Polish / Molding */}
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">پالش / گولہ (Polish &amp; Gola PKR)</Label>
              <Input
                type="number"
                min={0}
                value={adjustments.polishMoldingCharges || ''}
                onChange={(e) =>
                  setAdjustments((a) => ({
                    ...a,
                    polishMoldingCharges: Number(e.target.value) || 0,
                  }))
                }
                placeholder="0"
                className="h-8 text-xs font-mono tabular-nums"
              />
            </div>

            {/* Loading / Transport */}
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">لوڈنگ / کرایہ (Transport PKR)</Label>
              <Input
                type="number"
                min={0}
                value={adjustments.loadingTransportCharges || ''}
                onChange={(e) =>
                  setAdjustments((a) => ({
                    ...a,
                    loadingTransportCharges: Number(e.target.value) || 0,
                  }))
                }
                placeholder="0"
                className="h-8 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Dedicated Manual +/- Adjustment (کمی بیشی) */}
          <div className="pt-2.5 border-t border-border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-6 space-y-1">
              <Label className="text-[11px] font-bold text-foreground">
                مینوئل کمی بیشی کی تفصیل (Adjustment Label)
              </Label>
              <Input
                value={adjustments.manualAdjustmentLabel}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, manualAdjustmentLabel: e.target.value }))
                }
                placeholder="مثلاً راؤنڈ آف / خصوصی رعایت / اضافی کام"
                className="h-8 text-xs"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <Label className="text-[11px] font-bold text-foreground">
                رقم (+/- کمی بیشی PKR)
              </Label>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAdjustments((a) => ({
                      ...a,
                      manualAdjustmentAmount: (Number(a.manualAdjustmentAmount) || 0) - 500,
                    }))
                  }
                  className="h-8 px-2 text-rose-500 border-rose-500/30"
                  title="-500 PKR"
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <Input
                  type="number"
                  value={adjustments.manualAdjustmentAmount}
                  onChange={(e) =>
                    setAdjustments((a) => ({
                      ...a,
                      manualAdjustmentAmount: Number(e.target.value) || 0,
                    }))
                  }
                  className={`h-8 text-xs text-center font-mono tabular-nums font-bold ${
                    adjustments.manualAdjustmentAmount > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : adjustments.manualAdjustmentAmount < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : ''
                  }`}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAdjustments((a) => ({
                      ...a,
                      manualAdjustmentAmount: (Number(a.manualAdjustmentAmount) || 0) + 500,
                    }))
                  }
                  className="h-8 px-2 text-emerald-500 border-emerald-500/30"
                  title="+500 PKR"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">ایڈوانس وصولی (Advance Paid PKR)</Label>
              <Input
                type="number"
                min={0}
                value={adjustments.advancePaid || ''}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, advancePaid: Number(e.target.value) || 0 }))
                }
                placeholder="0"
                className="h-8 text-xs font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">نوٹ / شرائط (Notes)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثلاً: ڈلیوری 2 دن میں، پالش شامل..."
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>

        {/* RIGHT: Live Bill Summary & Export Buttons */}
        <div className="lg:col-span-5 rounded-xl border border-border bg-card p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>سب ٹوٹل ({totals.totalSqFt.toFixed(2)} sq.ft)</span>
              <span className="font-mono tabular-nums font-semibold text-foreground">
                PKR {totals.subtotal.toLocaleString('en-US')}
              </span>
            </div>
            {totals.discountPKR > 0 && (
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
                <span>رعایت (Discount)</span>
                <span className="font-mono tabular-nums font-semibold">
                  -PKR {totals.discountPKR.toLocaleString('en-US')}
                </span>
              </div>
            )}
            {totals.extras > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>اضافی چارجز (Cutting/Polish/Transport)</span>
                <span className="font-mono tabular-nums font-semibold text-foreground">
                  +PKR {totals.extras.toLocaleString('en-US')}
                </span>
              </div>
            )}
            {totals.manualAdj !== 0 && (
              <div
                className={`flex items-center justify-between font-semibold ${
                  totals.manualAdj > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                <span className="truncate pr-2">
                  {adjustments.manualAdjustmentLabel || 'مینوئل کمی بیشی'}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {totals.manualAdj > 0 ? '+' : ''}PKR {totals.manualAdj.toLocaleString('en-US')}
                </span>
              </div>
            )}

            <div className="pt-2.5 mt-2 border-t border-border flex items-baseline justify-between">
              <span className="text-sm font-black text-foreground">کل بل (Grand Total)</span>
              <span className="text-xl font-black font-mono tabular-nums text-amber-600 dark:text-amber-400">
                PKR {totals.grandTotal.toLocaleString('en-US')}
              </span>
            </div>

            {totals.advance > 0 && (
              <div className="pt-2 border-t border-border space-y-1">
                <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                  <span>ایڈوانس وصول (Advance)</span>
                  <span className="font-mono tabular-nums font-semibold">
                    PKR {totals.advance.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex items-center justify-between font-bold text-foreground">
                  <span>بقایا رقم (Balance Due)</span>
                  <span className="font-mono tabular-nums">
                    PKR {totals.balanceDue.toLocaleString('en-US')}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-border">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                onClick={handlePrintInvoice}
                disabled={rows.length === 0}
                className="h-9 text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>پرنٹ / PDF</span>
              </Button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`h-9 rounded-md px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  rows.length === 0
                    ? 'pointer-events-none opacity-40 bg-emerald-600 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>واٹس ایپ شیئر</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyBill}
                disabled={rows.length === 0}
                className="h-9 text-xs font-semibold gap-1.5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'کاپی ہو گیا' : 'بل کاپی کریں'}</span>
              </Button>

              {onSendToManualOrder && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    onSendToManualOrder({
                      materialName: slabConfig.materialName || 'Marble Slab',
                      lotId: slabConfig.lotId || `LOT-${Date.now().toString().slice(-4)}`,
                      unit,
                      slabConfig,
                      parts,
                      summary,
                    })
                  }
                  disabled={summary.totalPiecesPlaced === 0}
                  className="h-9 text-xs font-bold border-amber-500/50 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 gap-1.5"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  <span>آرڈر لسٹ میں بھیجیں</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
