
'use client';

import React from 'react';
import Image from 'next/image';
import { VanityLayout } from './vanity-layout';
import { KitchenLayout } from './kitchen-layout';
import { MiniEdgeSelector, edgeProfiles } from './order-form';
import type { Requirement } from '@/lib/types';
import { KitchenDesignerState } from '@/context/calculation-context';
import { PrintLayout } from './PrintLayout';
import { OrderQrCode } from './order-qrcode';
import { StairFrontView, latakDetailLabel } from './stair-front-view';

interface ProductionChallanPrintProps {
    name: string;
    requirements: Requirement[];
    letterheadUrl: string;
    details: string; // To get the Order ID
}

const parseSutarValue = (value: string): number => {
    if (!value) return 0;
    const stringValue = String(value);
    if (stringValue.includes('.')) {
      const parts = stringValue.split('.');
      const inches = parseInt(parts[0], 10) || 0;
      const sutar = parseInt(parts[1], 10) || 0;
      if (sutar > 0) {
        return inches + sutar / 8;
      }
      return inches;
    }
    return parseFloat(stringValue) || 0;
};

const EdgeProfileDisplay: React.FC<{ profileType?: keyof typeof edgeProfiles }> = ({ profileType }) => {
    if (!profileType || profileType === 'none') return <span className="text-muted-foreground italic">No Profile</span>;
    const profile = edgeProfiles[profileType];
    if (!profile) return <span>N/A</span>;
    
    const Icon = profile.icon;

    return (
        <span className="inline-flex flex-col items-center justify-center gap-0.5 align-middle">
            <Icon />
            <span className="font-bold text-red-600 text-[9px] uppercase leading-tight">{profile.name}</span>
        </span>
    );
};

// Sir's spec (2026-12-05): the production challan is the karigars' working
// document, so it must be quite detailed — latak pieces WITH their step,
// samosa (triangular winder) diagrams, book-match vs random, and one stairs
// job per A4 page with its diagram alongside.
function fmtNum(n: number): string {
    return Number(n.toFixed(1)).toString();
}

type LatakSides = { front?: boolean; back?: boolean; left?: boolean; right?: boolean; height?: string };

// Latak (overhang) pieces belong WITH their step in the challan, so the
// karigar sees at a glance which pieces are steps and which are latak.
// A latak side's piece is the side's length × the latak height — one piece
// per step, per side. Front/back run along the step length; left/right run
// along the tread depth. The latak is ALWAYS book-match, never random.
function latakPiecesForRow(row: { width: string; length: string; quantity: string; latak?: LatakSides }): Array<{ sideEn: string; sideUr: string; size: string; qty: number }> {
    const latak = row.latak;
    if (!latak) return [];
    const h = parseSutarValue(latak.height || '');
    if (h <= 0) return [];
    const qty = Math.max(1, parseInt(row.quantity || '1', 10) || 1);
    const out: Array<{ sideEn: string; sideUr: string; size: string; qty: number }> = [];
    const stepLen = row.length || '';
    const treadDep = row.width || '';
    if (latak.front) out.push({ sideEn: 'Front', sideUr: 'فرنٹ', size: `${fmtNum(h)}" x ${stepLen}"`, qty });
    if (latak.back) out.push({ sideEn: 'Back', sideUr: 'بیک', size: `${fmtNum(h)}" x ${stepLen}"`, qty });
    if (latak.left) out.push({ sideEn: 'Left', sideUr: 'لیفٹ', size: `${fmtNum(h)}" x ${treadDep}"`, qty });
    if (latak.right) out.push({ sideEn: 'Right', sideUr: 'رائٹ', size: `${fmtNum(h)}" x ${treadDep}"`, qty });
    return out;
}

// Default riser edges for a winder, same as the stairs calculator
// (order-form getDefaultRiserEdges): 1-step has only the bottom riser,
// 2-step adds one diagonal (samosa) riser, 3-step adds both diagonals.
function defaultWinderRiserEdges(type: string) {
    const base = { top: false, bottom: false, left: false, right: false, diag1: false, diag2: false };
    if (type === '2-step') return { ...base, bottom: true, diag1: true };
    if (type === '3-step') return { ...base, bottom: true, diag1: true, diag2: true };
    return { ...base, bottom: true };
}

// The cut pieces of a winder chowki, including the diagonal samosa risers
// — same lengths as the stairs calculator (order-form
// getWinderRisersInInches), so the karigar cuts exactly what was ordered.
function winderRiserPieces(winder: any): Array<{ name: string; nameUr: string; size: string; diagonal: boolean }> {
    const length = parseSutarValue(winder.length || '');
    const width = parseSutarValue(winder.width || '');
    const height = parseSutarValue(winder.riserHeight || '7');
    if (length <= 0 || width <= 0 || height <= 0) return [];
    const edges = winder.riserEdges || defaultWinderRiserEdges(winder.type || '1-step');
    const out: Array<{ name: string; nameUr: string; size: string; diagonal: boolean }> = [];
    if (edges.bottom) out.push({ name: 'Bottom Riser', nameUr: 'نیچے رائزر', size: `${fmtNum(width)}" x ${fmtNum(height)}"`, diagonal: false });
    if (edges.top) out.push({ name: 'Top Riser', nameUr: 'اوپر رائزر', size: `${fmtNum(width)}" x ${fmtNum(height)}"`, diagonal: false });
    if (edges.left) out.push({ name: 'Left Riser', nameUr: 'بائیں رائزر', size: `${fmtNum(length)}" x ${fmtNum(height)}"`, diagonal: false });
    if (edges.right) out.push({ name: 'Right Riser', nameUr: 'دائیں رائزر', size: `${fmtNum(length)}" x ${fmtNum(height)}"`, diagonal: false });
    if (winder.type === '2-step' && edges.diag1) {
        const d = Math.sqrt(width * width + length * length);
        out.push({ name: 'Samosa Riser (Diag 1)', nameUr: 'سموسہ رائزر (ترچھا ۱)', size: `${fmtNum(d)}" x ${fmtNum(height)}"`, diagonal: true });
    } else if (winder.type === '3-step') {
        if (edges.diag1) {
            const d = winder.turnDirection === 'right'
                ? Math.sqrt(Math.pow((2 / 3) * width, 2) + length * length)
                : Math.sqrt(width * width + Math.pow((2 / 3) * length, 2));
            out.push({ name: 'Samosa Riser (Diag 1)', nameUr: 'سموسہ رائزر (ترچھا ۱)', size: `${fmtNum(d)}" x ${fmtNum(height)}"`, diagonal: true });
        }
        if (edges.diag2) {
            const d = winder.turnDirection === 'right'
                ? Math.sqrt(width * width + Math.pow((2 / 3) * length, 2))
                : Math.sqrt(Math.pow((2 / 3) * width, 2) + length * length);
            out.push({ name: 'Samosa Riser (Diag 2)', nameUr: 'سموسہ رائزر (ترچھا ۲)', size: `${fmtNum(d)}" x ${fmtNum(height)}"`, diagonal: true });
        }
    }
    return out;
}

// Samosa (triangular winder) diagram: 1-step = one square landing,
// 2-step = the square split into two triangles, 3-step = three pieces
// fanning from one corner — so the karigar sees exactly how the turn is cut.
const WinderDiagram: React.FC<{ type: string; turnDirection?: string }> = ({ type, turnDirection }) => {
    const steps = type === '3-step' ? 3 : type === '2-step' ? 2 : 1;
    const flip = turnDirection === 'left';
    const lx = (x: number) => (flip ? 100 - x : x);
    const turnUr = turnDirection === 'left' ? 'بائیں موڑ' : turnDirection === 'right' ? 'دائیں موڑ' : '';
    return (
        <div className="flex flex-col items-center gap-0.5">
            <svg viewBox="0 0 100 100" className="w-16 h-16" role="img" aria-label={`Winder ${type}`}>
                <rect x="6" y="6" width="88" height="88" fill="#fff" stroke="#000" strokeWidth="2" />
                {steps === 2 && <line x1="6" y1="94" x2="94" y2="6" stroke="#000" strokeWidth="1.5" />}
                {steps === 3 && (
                    <g stroke="#000" strokeWidth="1.5">
                        <line x1={lx(6)} y1="6" x2={lx(94)} y2="50" />
                        <line x1={lx(6)} y1="6" x2={lx(50)} y2="94" />
                    </g>
                )}
                {steps === 1 && <text x="50" y="55" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#000">چوکی</text>}
                {steps === 2 && (
                    <g fontSize="12" fontWeight="bold" fill="#000">
                        <text x="68" y="32" textAnchor="middle">۱</text>
                        <text x="32" y="72" textAnchor="middle">۲</text>
                    </g>
                )}
                {steps === 3 && (
                    <g fontSize="12" fontWeight="bold" fill="#000">
                        <text x={lx(68)} y="26" textAnchor="middle">۱</text>
                        <text x={lx(66)} y="66" textAnchor="middle">۲</text>
                        <text x={lx(26)} y="66" textAnchor="middle">۳</text>
                    </g>
                )}
            </svg>
            <span className="text-[9px] font-bold text-gray-700">{type}{turnUr ? ` · ${turnUr}` : ''}</span>
        </div>
    );
};

// Totals for one stairs job, for the summary box on its own page.
function stairsJobSummary(details: any) {
    const rows = Array.isArray(details.dimensionRows) ? details.dimensionRows : [];
    const winders = Array.isArray(details.winders) ? details.winders : [];
    let steps = 0;
    let latakPieces = 0;
    let risers = 0;
    rows.forEach((row: any) => {
        steps += Math.max(0, parseInt(row.quantity || '0', 10) || 0);
        latakPieces += latakPiecesForRow(row).reduce((a, p) => a + p.qty, 0);
        if (row.riser?.quantity) risers += Math.max(0, parseInt(row.riser.quantity || '0', 10) || 0);
    });
    winders.forEach((w: any) => {
        latakPieces += latakPiecesForRow({ width: w.width, length: w.length, quantity: '1', latak: w.latak }).reduce((a, p) => a + p.qty, 0);
        // Sir's spec (2026-12-05): a winder comes WITH its riser — the
        // winder's riser pieces count in the riser total too.
        risers += winderRiserPieces(w).length;
    });
    return { steps, latakPieces, risers, winders: winders.length };
}

// Side-view diagram of one stairs job, drawn from the saved segments
// (or dimension rows + winders) — the whole flight at a glance, alongside
// the piece list on the job's own page.
const StairsSideDiagram: React.FC<{ details: any }> = ({ details }) => {
    type Block = { kind: 'flight' | 'landing'; run: number; rise: number; qty: number; label: string };
    const blocks: Block[] = [];
    const segments = Array.isArray(details.stairSegments) ? details.stairSegments : [];
    if (segments.length > 0) {
        segments.forEach((seg: any) => {
            if (seg.kind === 'steps') {
                const run = parseSutarValue(seg.width || '');
                const rise = parseSutarValue(seg.riser?.height || '7');
                const qty = Math.max(0, parseInt(seg.quantity || '0', 10) || 0);
                if (run > 0 && rise > 0 && qty > 0) blocks.push({ kind: 'flight', run, rise, qty, label: `${qty} سٹیپ` });
            } else if (seg.kind === 'chowki') {
                const run = parseSutarValue(seg.length || '');
                if (run > 0) blocks.push({ kind: 'landing', run, rise: 7, qty: 1, label: 'چوکی' });
            }
        });
    } else {
        const rows = Array.isArray(details.dimensionRows) ? details.dimensionRows : [];
        rows.forEach((row: any) => {
            const run = parseSutarValue(row.width || '');
            const rise = parseSutarValue(row.riser?.width || row.riser?.height || '7');
            const qty = Math.max(0, parseInt(row.quantity || '0', 10) || 0);
            if (run > 0 && rise > 0 && qty > 0) blocks.push({ kind: 'flight', run, rise, qty, label: `${qty} سٹیپ` });
        });
        const winders = Array.isArray(details.winders) ? details.winders : [];
        winders.forEach((w: any) => {
            const run = parseSutarValue(w.length || '');
            if (run > 0) blocks.push({ kind: 'landing', run, rise: 7, qty: 1, label: 'چوکی' });
        });
    }
    const totalRun = blocks.reduce((a, b) => a + b.run * b.qty, 0);
    const totalRise = blocks.filter((b) => b.kind === 'flight').reduce((a, b) => a + b.rise * b.qty, 0);
    if (blocks.length === 0 || totalRun <= 0 || totalRise <= 0) {
        return <p className="text-[10px] text-gray-500">ڈایاگرام کے لیے سائز درج نہیں</p>;
    }
    const baseY = 205;
    const s = Math.min(660 / totalRun, 185 / totalRise);
    const rects: React.ReactNode[] = [];
    const labels: React.ReactNode[] = [];
    let curX = 10;
    let stepsDone = 0;
    let lastRise = 7;
    blocks.forEach((b, bi) => {
        if (b.kind === 'flight') {
            lastRise = b.rise;
            for (let j = 0; j < b.qty; j += 1) {
                const x = curX + j * b.run * s;
                const y = baseY - (stepsDone + 1) * b.rise * s;
                rects.push(<rect key={`r-${bi}-${j}`} x={x} y={y} width={b.run * s} height={b.rise * s} fill="#fff" stroke="#000" strokeWidth="1.2" />);
            }
            labels.push(<text key={`l-${bi}`} x={curX + (b.qty * b.run * s) / 2} y={baseY + 16} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#000">{b.label}</text>);
            curX += b.qty * b.run * s;
            stepsDone += b.qty;
        } else {
            const y = baseY - stepsDone * lastRise * s - lastRise * s;
            rects.push(<rect key={`r-${bi}`} x={curX} y={y} width={b.run * s} height={lastRise * s} fill="#e5e7eb" stroke="#000" strokeWidth="1.2" />);
            labels.push(<text key={`l-${bi}`} x={curX + (b.run * s) / 2} y={y + lastRise * s / 2 + 4} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#000">{b.label}</text>);
            curX += b.run * s;
        }
    });
    return (
        <svg viewBox="0 0 700 230" className="w-full h-auto" role="img" aria-label="Stairs side view">
            <line x1="5" y1={baseY} x2={Math.min(695, curX + 10)} y2={baseY} stroke="#000" strokeWidth="1.5" />
            {rects}
            {labels}
        </svg>
    );
};

export const ProductionChallanPrint = React.forwardRef<HTMLDivElement, ProductionChallanPrintProps>(
  (props, ref) => {
    const { 
        requirements = [],
        letterheadUrl,
        details: orderId,
    } = props;
    
    const [printDate, setPrintDate] = React.useState('');
    React.useEffect(() => {
        setPrintDate(new Date().toLocaleDateString('en-GB'));
    }, []);

    const productionRequirements = requirements.filter(req => req.type !== 'fixing_material');

    if (productionRequirements.length === 0) {
        return null;
    }
    
    const groupedSimpleItems = productionRequirements.reduce((acc, req) => {
        if (['stairs', 'window-sill', 'floor', 'simple'].includes(req.type)) {
            const materialName = req.marble?.name || 'Marble';
            if (!acc[materialName]) {
                acc[materialName] = { marble: req.marble!, items: [] };
            }
            acc[materialName].items.push(req);
        }
        return acc;
    }, {} as Record<string, { marble: any; items: Requirement[] }>);

    const complexItems = productionRequirements.filter(req => ['kitchen', 'vanity'].includes(req.type));

    return (
      <div ref={ref} className="space-y-4">
        {Object.entries(groupedSimpleItems).flatMap(([materialName, group]) => {
            // Sir's spec (2026-12-05): SEPARATE PAGE PER JOB + A4. One stairs
            // job gets its own A4 page — one, two or three, however many are
            // to be made — with its diagram alongside. Each material already
            // gets its own pages; stairs are never mixed on one page with
            // another stairs job. Other standard items of the same material
            // (window-sill / floor / simple) share one page. The BILL stays
            // one single document — only the challan is split per job.
            const stairsReqs = group.items.filter((req) => req.type === 'stairs');
            const otherReqs = group.items.filter((req) => req.type !== 'stairs');
            const pages: Requirement[][] = [
                ...stairsReqs.map((req) => [req] as Requirement[]),
                ...(otherReqs.length > 0 ? [otherReqs] : []),
            ];
            return pages.map((pageItems, pageIdx) => (
           <div key={`simple-group-${materialName}-${pageIdx}`} className="print-page" data-print-page>
               <PrintLayout letterheadUrl={letterheadUrl}>
                    <div className="flex flex-col min-h-full">
                        <header>
                            <div className="text-center border-b-2 border-black pb-2">
                                <h2 className="text-xl font-bold uppercase tracking-wider text-gray-800">{pageItems.length === 1 && pageItems[0].type === 'stairs' ? `Production Challan: ${pageItems[0].name}` : 'Production Challan: Standard Items'}</h2>
                                <div className="flex justify-between items-center mt-2 px-4">
                                    <p className="text-sm"><strong>Order No:</strong> {orderId}</p>
                                    <div className="flex items-center gap-2">
                                        <strong>Material:</strong>
                                        {group.marble?.imageUrl && <Image src={group.marble.imageUrl} alt={materialName} width={24} height={24} className="rounded-sm object-cover" />}
                                        <span className="font-bold">{materialName}</span>
                                    </div>
                                    <p className="text-sm"><strong>Date:</strong> {printDate}</p>
                                </div>
                            </div>
                        </header>
                        <main className="mt-4 flex-grow">
                            <table className="w-full text-left text-xs border-collapse" style={{ tableLayout: 'fixed' }}>
                                <thead className="bg-gray-100">
                                <tr className="border-b-2 border-black">
                                    <th className="p-1 text-center border" style={{width: '4%'}}>#</th>
                                    <th className="p-1 text-left border" style={{width: '30%'}}>Type</th>
                                    <th className="p-1 text-center border" style={{width: '14%'}}>Size (W x L)</th>
                                    <th className="p-1 text-center border" style={{width: '8%'}}>Qty</th>
                                    <th className="p-1 text-center border" style={{width: '13%'}}>Edge Profile</th>
                                    <th className="p-1 text-center border" style={{width: '11%'}}>Design (ڈیزائن)</th>
                                    <th className="p-1 text-center border" style={{width: '20%'}}>Diagram</th>
                                </tr>
                                </thead>
                                <tbody>
                                    {pageItems.flatMap((simpleReq, i) => {
                                        const details = simpleReq.details || {};
                                        // Per-piece design (Sir's rule: every piece states
                                        // book-match or random). Only stairs stores a
                                        // design choice (details.designMode); other items
                                        // show '—'. Latak is ALWAYS book-match.
                                        const designLabel = details.designMode === 'random' ? 'رینڈم' : details.designMode === 'bookmatch' ? 'بک میچ' : '—';
                                        const rows = simpleReq.type === 'stairs' ? details.dimensionRows : simpleReq.type === 'window-sill' ? details.windowSillRows : [];
                                        if (rows && rows.length > 0) {
                                            const tableRows: React.ReactNode[] = [];
                                            rows.forEach((row: any, rowIndex: number) => {
                                                tableRows.push(
                                                    <tr key={`${simpleReq.id}-${row.id}-tread`} className="border-b page-break-inside-avoid">
                                                        <td className="p-1 text-center border align-middle">{i + rowIndex + 1}</td>
                                                        <td className="p-1 font-semibold border align-middle">{simpleReq.name} (Tread)</td>
                                                        <td className="p-1 text-center font-semibold border align-middle">{row.width}" x {row.length}"</td>
                                                        <td className="p-1 text-center font-bold border align-middle">{row.quantity}</td>
                                                        <td className="p-1 text-center border align-middle"><EdgeProfileDisplay profileType={details.globalProfileType} /></td>
                                                        <td className="p-1 text-center border align-middle font-semibold">{designLabel}</td>
                                                        <td className="p-1 border align-middle">
                                                            <div className="w-full h-24 flex items-center justify-center">
                                                                <MiniEdgeSelector edges={row.edges} width={parseSutarValue(row.width)} length={parseSutarValue(row.length)} onEdgeClick={() => {}} disabled={true} widthStr={row.width} lengthStr={row.length} innerCut={'innerCut' in row ? parseSutarValue(row.innerCut) : 0} isPrintMode={true} />
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );

                                                // Sir's spec (2026-12-05): latak pieces WITH their step —
                                                // each latak side is its own clearly-labelled row, right
                                                // under its step, with its own size and count, so the
                                                // karigar sees at a glance which pieces are steps and
                                                // which are latak. The latak is ALWAYS book-match.
                                                if (simpleReq.type === 'stairs') {
                                                    latakPiecesForRow(row).forEach((lp, lpIdx) => {
                                                        tableRows.push(
                                                            <tr key={`${simpleReq.id}-${row.id}-latak-${lpIdx}`} className="border-b page-break-inside-avoid bg-amber-50">
                                                                <td className="p-1 text-center border align-middle"></td>
                                                                <td className="p-1 border align-middle font-bold pl-4">↳ Latak — {lp.sideEn} (لٹک {lp.sideUr})</td>
                                                                <td className="p-1 text-center border align-middle font-semibold">{lp.size}</td>
                                                                <td className="p-1 text-center border align-middle font-bold">{lp.qty}</td>
                                                                <td className="p-1 text-center border align-middle">-</td>
                                                                <td className="p-1 text-center border align-middle font-semibold">بک میچ</td>
                                                                <td className="p-1 text-center text-xs text-gray-600 border align-middle">Latak / Overhang</td>
                                                            </tr>
                                                        );
                                                    });
                                                }

                                                if (simpleReq.type === 'stairs' && row.riser) {
                                                    if (row.riser.width && row.riser.length && row.riser.quantity) {
                                                        tableRows.push(
                                                            <tr key={`${simpleReq.id}-${row.id}-riser`} className="border-b page-break-inside-avoid bg-gray-50/50">
                                                                <td className="p-1 text-center border align-middle"></td>
                                                                <td className="p-1 text-gray-600 border align-middle font-medium pl-4">↳ Riser</td>
                                                                <td className="p-1 text-center border align-middle font-medium">{row.riser.width}" x {row.riser.length}"</td>
                                                                <td className="p-1 text-center border align-middle font-bold">{row.riser.quantity}</td>
                                                                <td className="p-1 text-center border align-middle">-</td>
                                                                <td className="p-1 text-center border align-middle font-semibold">{designLabel}</td>
                                                                <td className="p-1 text-center text-xs text-gray-500 border align-middle">Riser Material</td>
                                                            </tr>
                                                        );
                                                    }
                                                    if (row.riser.hasSkirting && row.riser.skirtingLength) {
                                                        const typeText = row.riser.skirtingType === 'two-sided' ? '2-Sided' : '1-Sided';
                                                        tableRows.push(
                                                            <tr key={`${simpleReq.id}-${row.id}-skirting`} className="border-b page-break-inside-avoid bg-gray-50/50">
                                                                <td className="p-1 text-center border align-middle"></td>
                                                                <td className="p-1 text-gray-600 border align-middle font-medium pl-4">↳ Skirting ({typeText})</td>
                                                                <td className="p-1 text-center border align-middle font-medium">6" x {row.riser.skirtingLength}"</td>
                                                                <td className="p-1 text-center border align-middle font-bold">{row.quantity}</td>
                                                                <td className="p-1 text-center border align-middle">-</td>
                                                                <td className="p-1 text-center border align-middle font-semibold">{designLabel}</td>
                                                                <td className="p-1 text-center text-xs text-gray-500 border align-middle">Skirting Material</td>
                                                            </tr>
                                                        );
                                                    }
                                                }
                                            });
                                            if (simpleReq.type === 'stairs' && Array.isArray(details.winders) && details.winders.length > 0) {
                                                details.winders.forEach((winder: any, wIndex: number) => {
                                                    if (parseFloat(winder.width) > 0 && parseFloat(winder.length) > 0) {
                                                        const isMain = winder.isMainLanding || winder.turnDirection === 'u-right' || winder.turnDirection === 'u-left';
                                                        const label = isMain
                                                            ? `Stair Landing / Chowki (${winder.type || '1-step'})`
                                                            : `Winder Chowki (${winder.type || '2-step'})`;
                                                        tableRows.push(
                                                            <tr key={`${simpleReq.id}-winder-${winder.id || wIndex}`} className="border-b page-break-inside-avoid bg-amber-50/40">
                                                                <td className="p-1 text-center border align-middle">C{wIndex + 1}</td>
                                                                <td className="p-1 font-semibold border align-middle">{label}</td>
                                                                <td className="p-1 text-center font-semibold border align-middle">{winder.width}" x {winder.length}"</td>
                                                                <td className="p-1 text-center font-bold border align-middle">1</td>
                                                                <td className="p-1 text-center border align-middle"><EdgeProfileDisplay profileType={details.globalProfileType} /></td>
                                                                <td className="p-1 text-center border align-middle font-semibold">{designLabel}</td>
                                                                <td className="p-1 border align-middle">
                                                                    <div className="w-full flex items-center justify-center">
                                                                        <WinderDiagram type={winder.type || '1-step'} turnDirection={winder.turnDirection} />
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                        // Sir's spec (2026-12-05): the winder's own latak
                                                        // pieces, and its samosa (diagonal) risers, as their
                                                        // own rows under the chowki — so the karigar sees
                                                        // every triangular piece he must cut.
                                                        latakPiecesForRow({ width: winder.width, length: winder.length, quantity: '1', latak: winder.latak }).forEach((lp, lpIdx) => {
                                                            tableRows.push(
                                                                <tr key={`${simpleReq.id}-winder-${winder.id || wIndex}-latak-${lpIdx}`} className="border-b page-break-inside-avoid bg-amber-50">
                                                                    <td className="p-1 text-center border align-middle"></td>
                                                                    <td className="p-1 border align-middle font-bold pl-4">↳ Latak — {lp.sideEn} (لٹک {lp.sideUr})</td>
                                                                    <td className="p-1 text-center border align-middle font-semibold">{lp.size}</td>
                                                                    <td className="p-1 text-center border align-middle font-bold">{lp.qty}</td>
                                                                    <td className="p-1 text-center border align-middle">-</td>
                                                                    <td className="p-1 text-center border align-middle font-semibold">بک میچ</td>
                                                                    <td className="p-1 text-center text-xs text-gray-600 border align-middle">Latak / Overhang</td>
                                                                </tr>
                                                            );
                                                        });
                                                        winderRiserPieces(winder).forEach((rp, rpIdx) => {
                                                            tableRows.push(
                                                                <tr key={`${simpleReq.id}-winder-${winder.id || wIndex}-riser-${rpIdx}`} className="border-b page-break-inside-avoid bg-gray-50/50">
                                                                    <td className="p-1 text-center border align-middle"></td>
                                                                    <td className="p-1 text-gray-600 border align-middle font-medium pl-4">↳ {rp.name} ({rp.nameUr}){rp.diagonal ? ' 🔺' : ''}</td>
                                                                    <td className="p-1 text-center border align-middle font-medium">{rp.size}</td>
                                                                    <td className="p-1 text-center border align-middle font-bold">1</td>
                                                                    <td className="p-1 text-center border align-middle">-</td>
                                                                    <td className="p-1 text-center border align-middle font-semibold">{designLabel}</td>
                                                                    <td className="p-1 text-center text-xs text-gray-500 border align-middle">Winder Riser</td>
                                                                </tr>
                                                            );
                                                        });
                                                    }
                                                });
                                            }
                                            return tableRows;
                                        } else if (simpleReq.type === 'floor' || simpleReq.type === 'simple') {
                                        const rawSqFt = Number(details.totalFloorArea || details.totalArea) || 0;
                                        return (
                                            <tr key={simpleReq.id} className="border-b">
                                            <td className="p-1 text-center border align-middle">{i + 1}</td>
                                            <td className="p-1 font-semibold border align-middle">{simpleReq.name}</td>
                                            <td colSpan={5} className="p-1 text-center border align-middle py-4 font-bold">Raw Area: {rawSqFt.toFixed(2)} sq.ft</td>
                                            </tr>
                                        )
                                        }
                                        return null;
                                    })}
                                </tbody>
                            </table>
                            {/* Sir's spec (2026-12-05): DETAILED production challan — the
                                stairs job's side-view diagram alongside its totals on its
                                own page, stating whether the job is book-match or random,
                                so the karigar understands exactly what to do. */}
                            {pageItems.filter((r) => r.type === 'stairs').map((stairsReq) => {
                                const sDetails = stairsReq.details || {};
                                const sSummary = stairsJobSummary(sDetails);
                                const sDesign = sDetails.designMode;
                                return (
                                    <div key={`stairs-summary-${stairsReq.id}`} className="mt-4 page-break-inside-avoid">
                                        <div className="flex gap-4 items-start">
                                            <div className="flex-1 border-2 border-black rounded p-2">
                                                <p className="text-xs font-bold mb-1">سائیڈ ویو — سیڑھی ڈایاگرام (Side View)</p>
                                                <StairsSideDiagram details={sDetails} />
                                            </div>
                                            <div className="w-56 border-2 border-black rounded p-2 text-xs space-y-1 shrink-0">
                                                <p className="font-bold text-sm">{stairsReq.name}</p>
                                                <p>ڈیزائن: <strong>{sDesign === 'random' ? '🎲 رینڈم' : sDesign === 'bookmatch' ? '🦋 بک میچ' : 'درج نہیں (دفتر سے پوچھیں)'}</strong></p>
                                                <p>لٹک: <strong>{latakDetailLabel(sDetails.latakDetail, true)}</strong></p>
                                                <p>سٹیپ: <strong>{sSummary.steps}</strong></p>
                                                <p>لٹک پیس: <strong>{sSummary.latakPieces}</strong></p>
                                                <p>رائزر: <strong>{sSummary.risers}</strong></p>
                                                <p>وینٹر / چوکی: <strong>{sSummary.winders}</strong></p>
                                                <p className="text-gray-500 pt-1">لٹک ہمیشہ بک میچ — کبھی رینڈم نہیں۔</p>
                                            </div>
                                        </div>
                                        {/* Sir's spec (2026-12-05): LIVE 2D DRAWING — the
                                            front look of the steps on the challan page too,
                                            next to the side view, so the karigar sees the
                                            style of the steps from the front and the side. */}
                                        {Array.isArray(sDetails.stairSegments) && sDetails.stairSegments.length > 0 && (
                                            <div className="mt-3 border-2 border-black rounded p-2">
                                                <StairFrontView
                                                    segments={sDetails.stairSegments}
                                                    unit={sDetails.selectedUnit || 'inches'}
                                                    zoom={1}
                                                    isUr
                                                    latakDetail={sDetails.latakDetail}
                                                    designMode={sDetails.designMode}
                                                />
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </main>
                         <footer className="mt-4 pt-4 border-t border-gray-300">
                            <div className="flex justify-between items-end px-8 py-4">
                                <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Checker Signature</p></div>
                                <OrderQrCode orderId={orderId} size={65} showLabel={false} className="border-0 p-0 shadow-none bg-transparent" />
                                <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Factory Manager</p></div>
                            </div>
                        </footer>
                    </div>
                </PrintLayout>
           </div>
            ));
        })}
        
        {complexItems.map((req) => {
            const reqDetails = req.details || {};
             if (req.type === 'kitchen') {
                  const kitchenDetails = reqDetails as KitchenDesignerState;
                  if (!kitchenDetails || !kitchenDetails.layout) return null;
                  const rawSqFt = Number((kitchenDetails as any).totalSqFt) || 0;
                  return (
                    <div key={`kitchen-prod-${req.id}`} className="print-page" data-print-page>
                         <PrintLayout letterheadUrl={letterheadUrl}>
                            <div className="flex flex-col min-h-full">
                                <header>
                                    <div className="text-center border-b-2 border-black pb-2">
                                        <h2 className="text-xl font-bold uppercase tracking-wider text-gray-800">Production Details: Kitchen - {req.name}</h2>
                                        <div className="flex justify-between items-center mt-2 px-2">
                                            <p className="text-xs"><strong>Order:</strong> {orderId}</p>
                                            <div className="flex items-center gap-2 text-xs">
                                                <strong>Material:</strong>
                                                {req.marble?.imageUrl && <Image src={req.marble.imageUrl} alt={req.marble.name} width={20} height={20} className="rounded-sm object-cover" />}
                                                <span>{req.marble?.name || 'Marble'}</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs">
                                                <strong>Edge:</strong> 
                                                <EdgeProfileDisplay profileType={kitchenDetails.profileType} />
                                            </div>
                                            <p className="text-xs"><strong>Area:</strong> {rawSqFt.toFixed(2)} sq.ft</p>
                                        </div>
                                    </div>
                                </header>
                                <main className="mt-4 w-full border-2 border-dashed flex-grow h-[180mm] overflow-hidden bg-white">
                                    <KitchenLayout layout={kitchenDetails.layout!} dimensions={{top: kitchenDetails.topPiece, left: kitchenDetails.leftPiece, right: kitchenDetails.rightPiece, islands: kitchenDetails.islands || [],}} textureUrl="" onEdgeToggle={() => {}} selectedEdges={kitchenDetails.selectedEdges || {}} isDimensioningMode={true} isPrintMode={true} onCutoutChange={() => {}} activeCutout={null} setActiveCutout={() => {}} zoom={1} />
                                </main>
                                 <footer className="mt-4 pt-4">
                                    <div className="flex justify-between items-end px-8">
                                        <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Cutter Signature</p></div>
                                        <OrderQrCode orderId={orderId} size={65} showLabel={false} className="border-0 p-0 shadow-none bg-transparent" />
                                        <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Polisher Signature</p></div>
                                    </div>
                                </footer>
                            </div>
                        </PrintLayout>
                    </div>
                )}
                
                if (req.type === 'vanity') {
                   if (!reqDetails.vanities) return null;
                    return reqDetails.vanities.map((vanity: any) => {
                        const vanityRawSqFt = Number(vanity.calculations?.totalArea) || 0;
                        return (
                           <div key={`vanity-prod-${vanity.id}`} className="print-page" data-print-page>
                               <PrintLayout letterheadUrl={letterheadUrl}>
                                <div className="flex flex-col min-h-full">
                                    <header>
                                        <div className="text-center border-b-2 border-black pb-2">
                                            <h2 className="text-xl font-bold uppercase tracking-wider text-gray-800">Production Details: {vanity.name}</h2>
                                            <div className="flex justify-between items-center mt-2 px-2">
                                                <p className="text-xs"><strong>Order:</strong> {orderId}</p>
                                                <div className="flex items-center gap-2 text-xs">
                                                    <strong>Material:</strong>
                                                    {req.marble?.imageUrl && <Image src={req.marble.imageUrl} alt={req.marble.name} width={20} height={20} className="rounded-sm object-cover" />}
                                                    <span>{req.marble?.name || 'Marble'}</span>
                                                </div>
                                                <div className="flex items-center gap-2 text-xs">
                                                    <strong>Edge:</strong> 
                                                    <EdgeProfileDisplay profileType={vanity.profileType} />
                                                </div>
                                                <p className="text-xs"><strong>Area:</strong> {vanityRawSqFt.toFixed(2)} sq.ft</p>
                                            </div>
                                        </div>
                                    </header>
                                    <main className="mt-4 w-full border-2 border-dashed flex-grow h-[180mm] overflow-hidden bg-white">
                                        <VanityLayout layout={vanity.layout} dimensions={vanity} profileType={vanity.profileType} selectedEdges={vanity.selectedEdges} onEdgeToggle={() => {}} marbleImageUrl="" sinks={vanity.sinks} backsplash={vanity.backsplash} lutak={vanity.lutak} isPrintMode={true} zoom={1} />
                                    </main>
                                     <footer className="mt-4 pt-4">
                                        <div className="flex justify-between items-end px-8">
                                            <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Production Head</p></div>
                                            <OrderQrCode orderId={orderId} size={65} showLabel={false} className="border-0 p-0 shadow-none bg-transparent" />
                                            <div className="text-center border-t border-black pt-1 w-48"><p className="text-[10px] font-bold">Quality Check</p></div>
                                        </div>
                                    </footer>
                                </div>
                              </PrintLayout>
                          </div>
                        )
                    })
                }

                return null;
        })}
      </div>
    );
  }
);

ProductionChallanPrint.displayName = 'ProductionChallanPrint';
