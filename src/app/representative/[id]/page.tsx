'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  getRepresentativeById,
  verifyRepresentativePin,
  getRepresentativeJobs,
  getOrders,
  saveRepresentativeJob,
  deleteRepresentativeJob,
  computeSiteMeasurementSection,
  getMarbles,
  getSiteVisitPhotos,
  getHomepageConfig,
  type Representative,
  type SiteVisitJob,
  type SiteMeasurementSection,
  type SiteMeasurementCategory,
  type SiteVisitJobStatus,
  type SiteVisitPhoto
} from '@/lib/admin-actions';
// Customer cards + rep activity: the rep sees ONLY their own assigned cards
// (no audit, no profit/loss — those stay with Sir in the admin panel).
import {
  logRepActivity,
  getCustomerCardMeta,
  buildCustomerCards,
  isCardVisibleToRep,
  SOURCE_LABELS,
  SOURCE_BADGE_CLASS,
  type CustomerCard,
} from '@/lib/customer-cards';
import { Icons } from '@/components/icons';
import { SiteVisitCameraUploader } from '@/components/site-visit-camera-uploader';
// A4 bill: the rep uses the SAME compact calculator as customers, and the
// bill is the ONE shared StoneExpertBill — no second bill design.
import { CompactCalculator, type CompactCalcTab } from '@/components/compact-calculator';
import { StoneExpertBill, calculateBillTotals } from '@/components/stone-expert-bill';
import { mergedRepRequirements, repWastageFor } from '@/lib/rep-bill';
import type { Marble, MarbleVariant, Requirement } from '@/lib/types';
import {
  UserCheck,
  ShieldCheck,
  KeyRound,
  Unlock,
  Lock,
  Phone,
  MapPin,
  Calendar,
  Plus,
  Trash2,
  Save,
  Printer,
  Share2,
  ClipboardList,
  Ruler,
  FileText,
  FileDown,
  CheckCircle2,
  Loader2,
  AlertCircle,
  LogOut,
  Search,
  Layers,
  Building2,
  Eye,
  EyeOff,
  ArrowLeft,
  Sparkles,
  MessageCircle,
  Camera,
  IdCard
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';

const MEASUREMENT_CATEGORIES: Array<{
  id: SiteMeasurementCategory;
  labelEn: string;
  labelUr: string;
  defaultUnit: 'inches' | 'feet';
  defaultRows: Array<{ label: string; width: number; length: number; qty: number }>;
}> = [
  {
    id: 'stairs',
    labelEn: 'Stairs (Steps + Risers)',
    labelUr: 'سیڑھیاں (سٹیپ اور رائزر)',
    defaultUnit: 'inches',
    defaultRows: [
      { label: 'Steps (ٹاپ سٹیپ)', width: 12, length: 42, qty: 18 },
      { label: 'Risers (رائزر)', width: 6.125, length: 42, qty: 18 },
      { label: 'Landing / Chowki (چوکی)', width: 42, length: 42, qty: 1 }
    ]
  },
  {
    id: 'window-sill',
    labelEn: 'Window Sills & Frames',
    labelUr: 'ونڈو سل / کھڑکیاں',
    defaultUnit: 'inches',
    defaultRows: [
      { label: 'Bedroom Window Sill', width: 9, length: 60, qty: 2 },
      { label: 'Lounge Window Sill', width: 9, length: 72, qty: 1 }
    ]
  },
  {
    id: 'floor',
    labelEn: 'Flooring (Rooms / Hall)',
    labelUr: 'فلورنگ (کمرے / ہال)',
    defaultUnit: 'feet',
    defaultRows: [
      { label: 'TV Lounge / Hall', width: 16, length: 20, qty: 1 },
      { label: 'Master Bedroom', width: 14, length: 16, qty: 1 }
    ]
  },
  {
    id: 'feature-wall',
    labelEn: 'Feature Walls / Media Wall',
    labelUr: 'فیچر والز / میڈیا وال',
    defaultUnit: 'feet',
    defaultRows: [
      { label: 'Main Feature Wall', width: 10, length: 12, qty: 1 }
    ]
  },
  {
    id: 'kitchen',
    labelEn: 'Kitchen Countertop',
    labelUr: 'کچن سلیب / کاؤنٹر',
    defaultUnit: 'inches',
    defaultRows: [
      { label: 'Main Counter Slab', width: 25, length: 120, qty: 1 },
      { label: 'Backsplash', width: 24, length: 120, qty: 1 }
    ]
  },
  {
    id: 'vanity',
    labelEn: 'Vanity / Washroom Top',
    labelUr: 'وینٹی / واش روم ٹاپ',
    defaultUnit: 'inches',
    defaultRows: [
      { label: 'Master Vanity Top', width: 22, length: 48, qty: 1 }
    ]
  },
  {
    id: 'simple',
    labelEn: 'General / Custom Pieces',
    labelUr: 'سادہ پیمائش / متفرق',
    defaultUnit: 'inches',
    defaultRows: [
      { label: 'Custom Slab / Threshold', width: 12, length: 36, qty: 1 }
    ]
  }
];

const STATUS_META: Record<SiteVisitJobStatus, { labelEn: string; labelUr: string; color: string }> = {
  assigned: { labelEn: 'Assigned', labelUr: 'نیا وزٹ', color: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  visited: { labelEn: 'Site Visited', labelUr: 'سائٹ وزٹ مکمل', color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  quoted: { labelEn: 'Bill Sent', labelUr: 'بل بن گیا', color: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30' },
  approved: { labelEn: 'Approved', labelUr: 'منظور شدہ', color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  completed: { labelEn: 'Completed', labelUr: 'مکمل', color: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30' }
};

function getCategoryMeta(cat: SiteMeasurementCategory) {
  return MEASUREMENT_CATEGORIES.find(c => c.id === cat) || MEASUREMENT_CATEGORIES[6];
}

export default function RepresentativeIndividualPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3">
          <Loader2 className="h-8 w-8 text-amber-500 animate-spin" />
          <span className="text-sm font-semibold text-slate-400">Loading Representative Portal...</span>
        </div>
      }
    >
      <RepresentativePortalContent />
    </Suspense>
  );
}

function RepresentativePortalContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const repId = decodeURIComponent(String(params?.id || ''));

  const [rep, setRep] = useState<Representative | null>(null);
  const [loadingRep, setLoadingRep] = useState(true);
  const [unlocked, setUnlocked] = useState(false);

  // Lock screen state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Portal workspace state
  const [activeTab, setActiveTab] = useState<'visits' | 'builder' | 'bills' | 'cards'>('visits');
  const [jobs, setJobs] = useState<SiteVisitJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [marbles, setMarbles] = useState<Marble[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SiteVisitJobStatus>('all');

  // My customer cards — only cards assigned to this rep (or brought by them).
  // NO audit, NO profit/loss here: that stays with Sir in the admin panel.
  const [myCards, setMyCards] = useState<CustomerCard[]>([]);
  const [cardsLoading, setCardsLoading] = useState(false);

  // Rep activity logging — Sir sees what this rep did, saved or not.
  // Measurement logs are throttled (one per job per 90 seconds).
  const activityOpenLoggedRef = useRef(false);
  const lastActivityLogRef = useRef<Record<string, number>>({});

  const logActivity = useCallback(
    (type: 'opened' | 'customer' | 'measurement' | 'bill_opened' | 'bill_saved', customerName: string, customerPhone: string, summary: string, saved: boolean, billTotal?: number) => {
      if (!rep) return;
      if (type === 'measurement') {
        const now = Date.now();
        const last = lastActivityLogRef.current[customerPhone] || 0;
        if (now - last < 90_000) return;
        lastActivityLogRef.current[customerPhone] = now;
      }
      void logRepActivity({
        representativeId: rep.id,
        representativeName: rep.nameEn,
        type,
        customerName,
        customerPhone,
        summary,
        billTotal,
        saved,
      });
    },
    [rep],
  );

  // Active job being measured/billed
  const [activeJob, setActiveJob] = useState<SiteVisitJob | null>(null);
  const [activeJobPhotos, setActiveJobPhotos] = useState<SiteVisitPhoto[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [savingBill, setSavingBill] = useState(false);
  const [syncToMainOrders, setSyncToMainOrders] = useState(true);
  const photoSectionRef = React.useRef<HTMLDivElement | null>(null);

  // A4 bill — the rep's complete detailed bill (Sir's ONE bill design),
  // built automatically from the calculator items + the measured sections.
  // VIEW / DOWNLOAD (PDF) / SHARE all live in this one dialog.
  const [isBillDialogOpen, setIsBillDialogOpen] = useState(false);
  const [billJob, setBillJob] = useState<SiteVisitJob | null>(null);
  const [letterheadUrl, setLetterheadUrl] = useState('');
  const [downloadingBillPdf, setDownloadingBillPdf] = useState(false);
  const [sharingBill, setSharingBill] = useState(false);
  const billRef = useRef<HTMLDivElement | null>(null);

  // Calculator — the SAME compact calculator customers use. The rep picks
  // the marble + variant (rate is locked from the live catalog — a rep
  // can never type a rate); each save appends one bill item.
  const [calcMarbleId, setCalcMarbleId] = useState('');
  const [calcVariantId, setCalcVariantId] = useState('');
  const [editingRequirementId, setEditingRequirementId] = useState<number | null>(null);

  // Add direct on-site customer dialog
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    customerCity: 'Islamabad',
    customerNotes: '',
    preferredVisitDate: new Date().toISOString().slice(0, 10),
    requestedCategories: ['stairs', 'floor'] as SiteMeasurementCategory[]
  });

  // Load representative profile & verify session PIN strictly scoped to this repId
  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingRep(true);
      try {
        const foundRep = await getRepresentativeById(repId);
        if (!active) return;
        setRep(foundRep);

        if (foundRep && typeof window !== 'undefined') {
          const savedPin = sessionStorage.getItem(`rep_portal_pin_${foundRep.id}`);
          const urlPin = searchParams?.get('pin');
          const candidatePin = urlPin || savedPin || '';
          if (candidatePin) {
            const res = await verifyRepresentativePin(candidatePin, foundRep.id);
            if (active && res.success) {
              sessionStorage.setItem(`rep_portal_pin_${foundRep.id}`, candidatePin.toUpperCase());
              setUnlocked(true);
            }
          }
        }
      } finally {
        if (active) setLoadingRep(false);
      }
    }
    if (repId) init();
    return () => {
      active = false;
    };
  }, [repId, searchParams]);

  const loadWorkspaceData = useCallback(async () => {
    if (!rep?.id) return;
    setLoadingJobs(true);
    setCardsLoading(true);
    try {
      // Strictly query ONLY this representative's isolated jobs
      const [repJobs, marbleCatalog, homepageConfig] = await Promise.all([
        getRepresentativeJobs(rep.id),
        getMarbles(),
        getHomepageConfig().catch(() => null)
      ]);
      setJobs(repJobs.filter(j => j.representativeId === rep.id));
      setMarbles(marbleCatalog);
      // Letterhead (if Sir uploaded one) tops the A4 bill, like the admin bill.
      setLetterheadUrl(homepageConfig?.letterheadUrl || '');
      // My customer cards: every order for this rep's customers (app +
      // rep + admin sources), filtered to what this rep may see. The
      // audit + profit/loss are NOT built here (includeAudit: false) —
      // those stay with Sir in the admin panel.
      try {
        const [allOrders, meta] = await Promise.all([
          getOrders().catch(() => []),
          getCustomerCardMeta().catch(() => ({})),
        ]);
        const cards = buildCustomerCards(allOrders, repJobs, meta, [], { includeAudit: false });
        setMyCards(cards.filter(c => isCardVisibleToRep(c, rep.id)));
      } catch {
        setMyCards([]);
      } finally {
        setCardsLoading(false);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, [rep?.id]);

  useEffect(() => {
    if (unlocked && rep?.id) {
      loadWorkspaceData();
      // Sir sees that this rep opened the portal today — even if nothing
      // is saved afterwards.
      if (!activityOpenLoggedRef.current) {
        activityOpenLoggedRef.current = true;
        void logRepActivity({
          representativeId: rep.id,
          representativeName: rep.nameEn,
          type: 'opened',
          customerName: '',
          customerPhone: '',
          summary: 'نمائندے نے اپنا پورٹل کھولا۔',
          saved: false,
        });
      }
    }
  }, [unlocked, rep?.id, loadWorkspaceData]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setVerifying(true);
    try {
      const res = await verifyRepresentativePin(pinInput, repId);
      if (res.success && res.representative) {
        setRep(res.representative);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(`rep_portal_pin_${res.representative.id}`, pinInput.trim().toUpperCase());
        }
        setUnlocked(true);
      } else {
        setAuthError(res.error || 'غلط پن! براہ کرم اپنا درست پن درج کریں۔');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleLock = () => {
    if (rep?.id && typeof window !== 'undefined') {
      sessionStorage.removeItem(`rep_portal_pin_${rep.id}`);
    }
    setUnlocked(false);
    setPinInput('');
    setActiveJob(null);
  };

  // Load verification photos whenever the active job changes
  const activeJobId = activeJob?.id || '';
  useEffect(() => {
    let active = true;
    async function fetchPhotos() {
      if (!activeJobId || !rep?.id) {
        setActiveJobPhotos([]);
        return;
      }
      setLoadingPhotos(true);
      try {
        const list = await getSiteVisitPhotos(activeJobId, rep.id);
        if (active) {
          setActiveJobPhotos(list);
          setJobs(prev =>
            prev.map(j => (j.id === activeJobId ? { ...j, photoCount: list.length } : j))
          );
        }
      } finally {
        if (active) setLoadingPhotos(false);
      }
    }
    fetchPhotos();
    return () => {
      active = false;
    };
  }, [activeJobId, rep?.id]);

  // Start measuring / photographing an assigned or existing customer job
  const openJobInBuilder = (job: SiteVisitJob, options?: { focusPhotos?: boolean }) => {
    // Deep clone so editing doesn't mutate list until saved
    const cloned: SiteVisitJob = JSON.parse(JSON.stringify(job));
    if (!cloned.siteMeasurements || cloned.siteMeasurements.length === 0) {
      const initialCats: SiteMeasurementCategory[] =
        cloned.requestedCategories && cloned.requestedCategories.length > 0
          ? cloned.requestedCategories
          : ['stairs'];
      cloned.siteMeasurements = initialCats.map((cat, idx) => createDefaultSection(cat, idx));
    }
    setActiveJob(recalculateJob(cloned));
    setActiveTab('builder');
    // Sir sees the rep opened this customer's bill — even if it is never saved.
    logActivity('bill_opened', cloned.customerName || '', cloned.customerPhone || '', `بل کھولا: ${cloned.customerName || 'کسٹمر'}${cloned.grandTotalPKR ? ` — اب تک PKR ${cloned.grandTotalPKR.toLocaleString()}` : ''}`, false, cloned.grandTotalPKR || undefined);
    if (options?.focusPhotos) {
      setTimeout(() => {
        photoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  };

  const createDefaultSection = (cat: SiteMeasurementCategory, index = 0): SiteMeasurementSection => {
    const meta = getCategoryMeta(cat);
    // EMPTY BY DESIGN — a new section starts with NO material and NO
    // rows. The old pre-filled example measurements (18 steps, a lounge
    // and a bedroom) could be saved as if they were the customer's real
    // sizes; the A4 bill must come from REAL values only.
    return computeSiteMeasurementSection({
      id: `sec_${Date.now()}_${index}_${Math.floor(Math.random() * 1000)}`,
      category: cat,
      title: `${meta.labelEn} — ${meta.labelUr}`,
      materialId: '',
      materialName: '',
      ratePerSqFt: 0,
      unit: meta.defaultUnit,
      rows: [],
      totalSqFt: 0,
      wastagePercent: repWastageFor(cat),
      finalSqFt: 0,
      extraLabel: cat === 'stairs' ? 'Latak / Bullnose / Polish' : 'Edge Polish / Chemical',
      extraCharges: 0,
      subtotal: 0,
      notes: ''
    });
  };

  const recalculateJob = (job: SiteVisitJob): SiteVisitJob => {
    const sections = (job.siteMeasurements || []).map(computeSiteMeasurementSection);
    // The bill is ONE list of requirements (calculator items first, then
    // the measured sections converted) priced by the ONE shared bill
    // maths — material + edge + extras + fixing labour + delivery (one
    // Suzuki trip PKR 6,000 per 200 sq ft). Wastage: vanity 20%, others
    // 15% — set by the rule, never by the rep.
    const requirements = mergedRepRequirements({ ...job, siteMeasurements: sections }, marbles);
    const totals = calculateBillTotals(requirements);
    const grandTotalSqFt = Number(
      totals.reqBills.reduce((s, b) => s + (b.isFixedPrice ? 0 : b.grossSqFt), 0).toFixed(2)
    );
    return {
      ...job,
      siteMeasurements: sections,
      requirements: job.requirements || [],
      deliveryCost: totals.delivery,
      grandTotalSqFt,
      grandTotalPKR: Math.round(totals.grandTotal)
    };
  };

  const handleAddSection = (cat: SiteMeasurementCategory) => {
    if (!activeJob) return;
    const nextSection = createDefaultSection(cat, activeJob.siteMeasurements.length);
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: [...activeJob.siteMeasurements, nextSection]
      })
    );
  };

  const handleRemoveSection = (sectionId: string) => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.filter(s => s.id !== sectionId)
      })
    );
  };

  const handleUpdateSection = (sectionId: string, patch: Partial<SiteMeasurementSection>) => {
    if (!activeJob) return;
    // Throttled (90 s): Sir sees the rep is measuring this customer, even
    // if the bill is never saved.
    logActivity('measurement', activeJob.customerName || '', activeJob.customerPhone || '', `پیمائش لکھ رہا ہے: ${activeJob.customerName || 'کسٹمر'}`, false);
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.map(s =>
          s.id === sectionId ? { ...s, ...patch } : s
        )
      })
    );
  };

  const handleSelectMarbleForSection = (sectionId: string, marbleId: string) => {
    const found = marbles.find(m => m.id === marbleId);
    if (!found) return;
    const minRate =
      found.variants?.map(v => v.price).filter((p): p is number => typeof p === 'number' && p > 0) || [];
    // No priced variant: rate 0, never an invented fallback — the rep
    // sees "ریٹ نہیں ہے" and picks a priced marble instead.
    const rate = minRate.length > 0 ? Math.min(...minRate) : 0;
    handleUpdateSection(sectionId, {
      materialId: found.id,
      materialName: found.name,
      ratePerSqFt: rate
    });
  };

  // The Inches/Feet toggle CONVERTS the typed numbers (1 ft = 12 in) —
  // the old toggle only changed the label, so one tap could multiply a
  // bill by 144×.
  const handleChangeSectionUnit = (sectionId: string, nextUnit: 'inches' | 'feet') => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.map(sec => {
          if (sec.id !== sectionId || sec.unit === nextUnit) return sec;
          const factor = nextUnit === 'feet' ? 1 / 12 : 12;
          return {
            ...sec,
            unit: nextUnit,
            rows: sec.rows.map(r => ({
              ...r,
              width: Number((r.width * factor).toFixed(2)),
              length: Number((r.length * factor).toFixed(2))
            }))
          };
        })
      })
    );
  };

  const handleAddRow = (sectionId: string) => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            rows: [
              ...sec.rows,
              {
                id: `row_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                label: `Item ${sec.rows.length + 1}`,
                // Empty — the rep types the REAL measured size. A
                // pre-filled size could end up on the bill unnoticed.
                width: 0,
                length: 0,
                qty: 1,
                sqFt: 0
              }
            ]
          };
        })
      })
    );
  };

  const handleUpdateRow = (
    sectionId: string,
    rowId: string,
    patch: Partial<{ label: string; width: number; length: number; qty: number }>
  ) => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            rows: sec.rows.map(r => (r.id === rowId ? { ...r, ...patch } : r))
          };
        })
      })
    );
  };

  const handleRemoveRow = (sectionId: string, rowId: string) => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        siteMeasurements: activeJob.siteMeasurements.map(sec => {
          if (sec.id !== sectionId) return sec;
          return {
            ...sec,
            rows: sec.rows.filter(r => r.id !== rowId)
          };
        })
      })
    );
  };

  // Calculator — the SAME compact calculator customers use. onSave gives
  // { total, details, variant, type }; the bill item is built from that
  // and appended to the job, so the A4 bill builds itself as items are
  // selected. Rate and wastage come from the live catalog / admin rule —
  // the rep never types them.
  const calcPricedVariants = useMemo(() => {
    const m = marbles.find(x => x.id === calcMarbleId);
    return (m?.variants || []).filter(v => typeof v.price === 'number' && v.price > 0);
  }, [marbles, calcMarbleId]);
  const calcMarble = useMemo(
    () => marbles.find(x => x.id === calcMarbleId) || null,
    [marbles, calcMarbleId]
  );
  const calcVariant = useMemo(
    () => calcPricedVariants.find(v => v.id === calcVariantId) || calcPricedVariants[0] || null,
    [calcPricedVariants, calcVariantId]
  );

  // Default the calculator to the first marble with a live price.
  useEffect(() => {
    if (calcMarbleId || marbles.length === 0) return;
    const first = marbles.find(m => (m.variants || []).some(v => typeof v.price === 'number' && v.price > 0));
    if (first) setCalcMarbleId(first.id);
  }, [marbles, calcMarbleId]);

  const handleCalculatorSave = (saved: { total: number; details: any; variant?: MarbleVariant | null; type: CompactCalcTab }) => {
    if (!activeJob || !calcMarble) return;
    if (!saved.variant || typeof saved.variant.price !== 'number' || saved.variant.price <= 0) {
      toast({
        variant: 'destructive',
        title: 'ریٹ نہیں ہے',
        description: 'اس ماربل کا ریٹ ابھی نہیں لگا — پہلے کوئی اور ماربل منتخب کریں۔'
      });
      return;
    }
    const req: Requirement = {
      id: Date.now(),
      type: saved.type,
      name: saved.type === 'simple' ? 'General / Custom' : calcMarble.name,
      total: Math.round(saved.total || 0),
      details: saved.details,
      marbleId: calcMarble.id,
      variantId: saved.variant.id,
      marble: calcMarble,
      variant: saved.variant
    };
    setActiveJob(recalculateJob({ ...activeJob, requirements: [...(activeJob.requirements || []), req] }));
    toast({
      title: 'آئٹم بل میں شامل ہو گیا',
      description: `${calcMarble.name} — PKR ${req.total.toLocaleString()}`
    });
  };

  const handleCalculatorEditSave = (saved: { total: number; details: any; variant?: MarbleVariant | null; type: CompactCalcTab }) => {
    if (!activeJob || editingRequirementId == null) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        requirements: (activeJob.requirements || []).map(r =>
          r.id === editingRequirementId
            ? {
                ...r,
                total: Math.round(saved.total || 0),
                details: saved.details,
                variant: saved.variant || r.variant,
                variantId: saved.variant?.id || r.variantId
              }
            : r
        )
      })
    );
    setEditingRequirementId(null);
  };

  const handleRemoveRequirement = (reqId: number) => {
    if (!activeJob) return;
    setActiveJob(
      recalculateJob({
        ...activeJob,
        requirements: (activeJob.requirements || []).filter(r => r.id !== reqId)
      })
    );
  };

  // The A4 bill's items, live: calculator items first, then the measured
  // sections converted. One memo feeds the items list, the footer and the
  // bill dialog — the same list, everywhere.
  const billRequirements = useMemo(
    () => (activeJob ? mergedRepRequirements(activeJob, marbles) : []),
    [activeJob, marbles]
  );
  const billTotals = useMemo(
    () => calculateBillTotals(billRequirements, activeJob?.deliveryCost || 0),
    [billRequirements, activeJob?.deliveryCost]
  );

  // The bill dialog can show any saved bill (from the bills tab too), so
  // its items are derived from the opened job, not the active one.
  const dialogRequirements = useMemo(
    () => (billJob ? mergedRepRequirements(billJob, marbles) : []),
    [billJob, marbles]
  );

  // The calculator item being edited (locked calculator, pre-filled).
  const editingRequirement = useMemo(
    () =>
      editingRequirementId != null
        ? (activeJob?.requirements || []).find(r => r.id === editingRequirementId) || null
        : null,
    [activeJob?.requirements, editingRequirementId]
  );

  const openBillDialog = (job: SiteVisitJob) => {
    setBillJob(job);
    setIsBillDialogOpen(true);
  };

  const handleDownloadBillPdf = async () => {
    if (!billRef.current || !billJob) return;
    setDownloadingBillPdf(true);
    try {
      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');
      const el = billRef.current;
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = 210;
      const pageHeight = 297;
      const margin = 10;
      const imgWidth = pageWidth - margin * 2;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = margin;
      pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight);
      heightLeft -= pageHeight - margin * 2;
      while (heightLeft > 0) {
        position = heightLeft - imgHeight + margin;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight);
        heightLeft -= pageHeight - margin * 2;
      }
      pdf.save(`Stone_Expert_Bill_${billJob.id}.pdf`);
      toast({ title: 'بل ڈاؤن لوڈ ہو گیا (PDF)' });
    } catch (e) {
      console.error('Bill PDF download failed', e);
      toast({ variant: 'destructive', title: 'PDF نہیں بن سکا', description: 'دوبارہ کوشش کریں۔' });
    } finally {
      setDownloadingBillPdf(false);
    }
  };

  const handleShareBill = async () => {
    if (!billRef.current || !billJob) return;
    setSharingBill(true);
    try {
      const html2canvas = (await import('html2canvas')).default;
      const el = billRef.current;
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('No image');
      const file = new File([blob], `Stone_Expert_Bill_${billJob.id}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Stone Expert Bill — ${billJob.customerName}`,
          text: `Stone Expert Bill ${billJob.id} — PKR ${(billJob.grandTotalPKR || 0).toLocaleString()}`
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Stone_Expert_Bill_${billJob.id}.png`;
        a.click();
        URL.revokeObjectURL(url);
        toast({ title: 'شیئر دستیاب نہیں — بل کی تصویر ڈاؤن لوڈ کر دی گئی' });
      }
    } catch (e) {
      console.error('Bill share failed', e);
      toast({ variant: 'destructive', title: 'شیئر نہیں ہو سکا', description: 'دوبارہ کوشش کریں۔' });
    } finally {
      setSharingBill(false);
    }
  };

  const handlePrintBill = () => {
    // The bill dialog's print CSS (globals.css) expands the dialog and
    // hides the page behind it, so only the A4 bill prints.
    window.print();
  };

  const handleCreateDirectCustomer = async () => {
    if (!rep) return;
    if (!newCustomer.customerName.trim() || !newCustomer.customerPhone.trim()) {
      toast({
        variant: 'destructive',
        title: 'معلومات نامکمل ہیں',
        description: 'کسٹمر کا نام اور فون نمبر درج کریں۔'
      });
      return;
    }

    const res = await saveRepresentativeJob({
      representativeId: rep.id,
      representativeName: rep.nameEn,
      customerName: newCustomer.customerName,
      customerPhone: newCustomer.customerPhone,
      customerAddress: newCustomer.customerAddress,
      customerCity: newCustomer.customerCity,
      customerNotes: newCustomer.customerNotes,
      requestedCategories: newCustomer.requestedCategories,
      preferredVisitDate: newCustomer.preferredVisitDate,
      status: 'visited',
      createdBy: 'representative',
      siteMeasurements: []
    });

    if (res.success && res.job) {
      toast({
        title: 'نیا کسٹمر شامل ہو گیا',
        description: 'اب آپ اس کی سائٹ پیمائش اور بل بنا سکتے ہیں۔'
      });
      // Sir sees the customer name was entered — this is saved work.
      logActivity('customer', newCustomer.customerName, newCustomer.customerPhone, `نیا کسٹمر ڈالا: ${newCustomer.customerName} (${newCustomer.customerPhone})`, true);
      setIsNewCustomerOpen(false);
      setNewCustomer({
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        customerCity: 'Islamabad',
        customerNotes: '',
        preferredVisitDate: new Date().toISOString().slice(0, 10),
        requestedCategories: ['stairs', 'floor']
      });
      await loadWorkspaceData();
      openJobInBuilder(res.job);
    } else {
      // HONEST SAVE: a failed Firestore write is never reported as saved —
      // the customer exists only in this phone's cache until it saves.
      toast({
        variant: 'destructive',
        title: 'محفوظ نہیں ہوا',
        description: res.error || 'انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔'
      });
    }
  };

  const handleSaveBill = async () => {
    if (!activeJob || !rep) return;
    setSavingBill(true);
    try {
      const nextStatus: SiteVisitJobStatus =
        activeJob.status === 'assigned' && activeJob.grandTotalPKR > 0 ? 'quoted' : activeJob.status;

      const res = await saveRepresentativeJob(
        {
          ...activeJob,
          representativeId: rep.id,
          representativeName: rep.nameEn,
          photoCount: activeJobPhotos.length,
          status: nextStatus
        },
        { syncToOrders: syncToMainOrders }
      );

      if (res.success && res.job) {
        setActiveJob(res.job);
        await loadWorkspaceData();
        // Sir sees the bill was made and saved, with its total.
        logActivity('bill_saved', res.job.customerName || '', res.job.customerPhone || '', `بل محفوظ کیا: ${res.job.customerName || 'کسٹمر'} — PKR ${res.job.grandTotalPKR.toLocaleString()}`, true, res.job.grandTotalPKR);
        // HONEST SAVE: only claim the admin sync when Firestore confirms
        // the order was actually written.
        if (syncToMainOrders && res.syncedToAdmin) {
          toast({
            title: 'بل محفوظ اور ایڈمن پینل سے سنک ہو گیا!',
            description: `Bill ID: ${res.job.id} • Total: PKR ${res.job.grandTotalPKR.toLocaleString()}`
          });
        } else if (syncToMainOrders) {
          toast({
            title: 'بل محفوظ ہو گیا',
            description: `Bill ID: ${res.job.id} • Total: PKR ${res.job.grandTotalPKR.toLocaleString()} — مین آرڈرز سے سنک نہیں ہوا (کل رقم صفر ہے یا سنک بند ہے)۔`
          });
        } else {
          toast({
            title: 'بل محفوظ ہو گیا',
            description: `Bill ID: ${res.job.id} • Total: PKR ${res.job.grandTotalPKR.toLocaleString()} — صرف آپ کے پورٹل میں، مین آرڈرز سے سنک نہیں ہوا۔`
          });
        }
      } else {
        // HONEST SAVE: a failed Firestore write is never reported as
        // saved — the bill is only in this phone's cache until it saves.
        toast({
          variant: 'destructive',
          title: 'محفوظ نہیں ہوا',
          description: res.error || 'دوبارہ کوشش کریں۔'
        });
      }
    } finally {
      setSavingBill(false);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!rep) return;
    if (!window.confirm('کیا آپ واقعی یہ ریکارڈ حذف کرنا چاہتے ہیں؟')) return;
    await deleteRepresentativeJob(jobId, rep.id);
    if (activeJob?.id === jobId) {
      setActiveJob(null);
      setActiveTab('visits');
    }
    await loadWorkspaceData();
    toast({ title: 'ریکارڈ حذف ہو گیا' });
  };

  const buildWhatsAppQuotationUrl = (job: SiteVisitJob) => {
    const cleanPhone = (job.customerPhone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.startsWith('0') ? `92${cleanPhone.slice(1)}` : cleanPhone;

    // The SAME bill the portal shows: calculator items + measured
    // sections, priced by the one shared bill maths.
    const reqs = mergedRepRequirements(job, marbles);
    const totals = calculateBillTotals(reqs, job.deliveryCost || 0);
    const itemLines = totals.reqBills
      .map(
        (b, idx) =>
          `${idx + 1}. *${b.materialName}*${b.variantLabel ? ` (${b.variantLabel})` : ''}\n   Area: ${b.grossSqFt} Sq.Ft @ PKR ${b.rate}/sqft\n   Subtotal: *PKR ${b.total.toLocaleString()}*`
      )
      .join('\n\n');

    const photoCount = activeJob?.id === job.id ? activeJobPhotos.length : (job.photoCount || 0);
    const photoLine = photoCount > 0 ? `\n*Site Verification Photos:* ${photoCount} uploaded` : '';
    const msg = `*STONE EXPERT — ON-SITE QUOTATION*\nBill Ref: ${job.id}\nRepresentative: ${rep?.nameEn} (${rep?.phone})\n\n*Customer:* ${job.customerName}\n*Site:* ${job.customerAddress || job.customerCity || 'On-Site'}\n\n${itemLines}\n\n*Total Area:* ${job.grandTotalSqFt} Sq.Ft\n*Delivery (${totals.trips} trip${totals.trips === 1 ? '' : 's'}):* PKR ${totals.delivery.toLocaleString()}\n*Grand Total:* PKR ${job.grandTotalPKR.toLocaleString()}\n*قسطیں:* 70% PKR ${Math.round(job.grandTotalPKR * 0.7).toLocaleString()} • 20% PKR ${Math.round(job.grandTotalPKR * 0.2).toLocaleString()} • 10% PKR ${Math.round(job.grandTotalPKR * 0.1).toLocaleString()}${photoLine}\n\nPlot # 375-A, Potohar Road, I-9/3, Islamabad\nhttps://stoneexpert.net`;

    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  };

  const filteredJobs = useMemo(() => {
    return jobs.filter(j => {
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        j.customerName.toLowerCase().includes(q) ||
        j.customerPhone.toLowerCase().includes(q) ||
        (j.customerAddress || '').toLowerCase().includes(q) ||
        j.id.toLowerCase().includes(q)
      );
    });
  }, [jobs, statusFilter, searchQuery]);

  const savedBills = useMemo(
    () =>
      jobs.filter(
        j =>
          ((j.siteMeasurements && j.siteMeasurements.length > 0) ||
            (j.requirements && j.requirements.length > 0)) &&
          j.grandTotalPKR > 0
      ),
    [jobs]
  );

  // Loading state
  if (loadingRep) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 text-amber-500 animate-spin" />
        <span className="text-sm text-slate-400">نمائندہ پورٹل لوڈ ہو رہا ہے...</span>
      </div>
    );
  }

  // Representative not found
  if (!rep) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-red-400" />
        <h1 className="text-xl font-bold">نمائندہ اکاؤنٹ نہیں ملا (Representative Not Found)</h1>
        <p className="text-xs text-slate-400 max-w-sm">
          یہ لنک درست نہیں یا نمائندہ اکاؤنٹ حذف کر دیا گیا ہے۔ براہ کرم یونیورسل لاگ ان صفحے سے لاگ ان کریں۔
        </p>
        <Button asChild className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold">
          <Link href="/representative">Representative Login</Link>
        </Button>
      </div>
    );
  }

  // PIN Lock Screen strictly scoped to this repId
  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[10px]">
              Private Representative Portal
            </Badge>
            <h1 className="text-xl font-extrabold text-white">{rep.nameEn}</h1>
            {rep.nameUr && (
              <p className="text-base font-bold text-amber-400 font-urdu" dir="rtl">
                {rep.nameUr}
              </p>
            )}
            <p className="text-xs text-slate-400">{rep.regionEn}</p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  Personal PIN
                </span>
                <span dir="rtl" className="text-amber-400">
                  ذاتی پن درج کریں
                </span>
              </Label>
              <div className="relative">
                <Input
                  type={showPin ? 'text' : 'password'}
                  value={pinInput}
                  onChange={e => setPinInput(e.target.value)}
                  placeholder="Enter your PIN"
                  className="h-12 bg-slate-950 border-slate-700 text-white font-mono text-base tracking-widest pr-11"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowPin(p => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span dir="rtl">{authError}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={verifying}
              className="w-full h-11 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold gap-2 cursor-pointer"
            >
              {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
              <span>پورٹل ان لاک کریں (Unlock Portal)</span>
            </Button>
          </form>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <Link href="/representative" className="hover:text-white flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" /> All Reps Login
            </Link>
            <span>Only {rep.nameEn}&apos;s data is accessible</span>
          </div>
        </div>
      </div>
    );
  }

  // Unlocked Isolated Field Workspace
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Executive Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md print:hidden">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Icons.logo src="/logo.png" alt="Stone Expert Logo" className="w-10 h-10 rounded-full object-contain shrink-0 shadow-sm" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-extrabold text-sm sm:text-base leading-tight">
                  {rep.nameEn}
                  {rep.nameUr ? ` (${rep.nameUr})` : ''}
                </h1>
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                  <ShieldCheck className="w-3 h-3 mr-1" /> Private Portal
                </Badge>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-3 h-3 text-amber-500" />
                <span>{rep.regionEn}</span>
                <span>•</span>
                <span>{rep.phone}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => setIsNewCustomerOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>نیا سائٹ کسٹمر (New Customer)</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleLock}
              className="gap-1.5 text-xs cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 pb-2.5 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('visits')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'visits'
                ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>میرے کسٹمرز / Site Visits ({jobs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!activeJob && jobs.length > 0) {
                openJobInBuilder(jobs[0]);
              } else {
                setActiveTab('builder');
              }
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'builder'
                ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Ruler className="w-4 h-4" />
            <span>سائٹ پیمائش اور آن لائن بل (Bill Builder)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bills')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'bills'
                ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>میرے محفوظ بل (Saved Bills: {savedBills.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cards')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'cards'
                ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <IdCard className="w-4 h-4" />
            <span>میرے کسٹمر کارڈ (My Customer Cards: {myCards.length})</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 print:hidden">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Assigned Visits</p>
            <p className="text-2xl font-black mt-0.5">{jobs.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Quotes Built</p>
            <p className="text-2xl font-black text-amber-600 mt-0.5">{savedBills.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Total Measured Sq.Ft</p>
            <p className="text-2xl font-black text-sky-600 mt-0.5">
              {Math.round(jobs.reduce((s, j) => s + (j.grandTotalSqFt || 0), 0)).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Total Quoted Value</p>
            <p className="text-xl sm:text-2xl font-black text-emerald-600 mt-0.5">
              PKR {jobs.reduce((s, j) => s + (j.grandTotalPKR || 0), 0).toLocaleString()}
            </p>
          </div>
        </div>

        {/* TAB 1: MY ASSIGNED CUSTOMERS */}
        {activeTab === 'visits' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search customer name, phone, address..."
                  className="pl-9 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'assigned', 'visited', 'quoted', 'approved', 'completed'] as const).map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st === 'all' ? 'All' : STATUS_META[st].labelEn}
                  </button>
                ))}
              </div>
            </div>

            {loadingJobs ? (
              <div className="py-12 text-center text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
                <span>آپ کے کسٹمرز لوڈ ہو رہے ہیں...</span>
              </div>
            ) : filteredJobs.length === 0 ? (
              <Card className="p-10 text-center space-y-4 border-dashed border-2">
                <ClipboardList className="w-12 h-12 text-amber-500 mx-auto" />
                <div className="space-y-1">
                  <h3 className="font-bold text-lg">ابھی کوئی کسٹمر وزٹ موجود نہیں</h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed" dir="rtl">
                    جب مین ایڈمن پینل آپ کو کوئی کسٹمر سائیٹ وزٹ دے گا تو وہ خودکار یہاں نظر آئے گا، یا آپ خود &quot;نیا سائٹ کسٹمر&quot; بٹن سے سائٹ پر ہی کسٹمر شامل کر کے بل بنا سکتے ہیں۔
                  </p>
                </div>
                <Button
                  onClick={() => setIsNewCustomerOpen(true)}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>نیا سائٹ کسٹمر شامل کریں</span>
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredJobs.map(job => {
                  const st = STATUS_META[job.status] || STATUS_META.assigned;
                  const cleanPhone = job.customerPhone.replace(/\D/g, '');
                  const waPhone = cleanPhone.startsWith('0') ? `92${cleanPhone.slice(1)}` : cleanPhone;

                  return (
                    <Card key={job.id} className="overflow-hidden border-slate-200 dark:border-slate-800 shadow-xs">
                      <CardHeader className="p-4 pb-3 bg-slate-50/70 dark:bg-slate-900/60 border-b flex flex-row items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className={`text-[10px] font-bold ${st.color}`}>
                              {st.labelEn} • {st.labelUr}
                            </Badge>
                            <span className="text-[10px] font-mono text-slate-500">{job.id}</span>
                          </div>
                          <CardTitle className="text-base font-extrabold">{job.customerName}</CardTitle>
                          <CardDescription className="text-xs flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-amber-600" />
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                              {job.customerPhone}
                            </span>
                            {job.preferredVisitDate && (
                              <>
                                <span>•</span>
                                <Calendar className="w-3 h-3 text-slate-400" />
                                <span>{job.preferredVisitDate}</span>
                              </>
                            )}
                          </CardDescription>
                        </div>

                        {job.grandTotalPKR > 0 && (
                          <div className="text-right shrink-0">
                            <p className="text-[10px] uppercase font-bold text-slate-500">Quoted Bill</p>
                            <p className="text-base font-black text-emerald-600 dark:text-emerald-400">
                              PKR {job.grandTotalPKR.toLocaleString()}
                            </p>
                            <p className="text-[10px] text-slate-500">{job.grandTotalSqFt} Sq.Ft</p>
                          </div>
                        )}
                      </CardHeader>

                      <CardContent className="p-4 space-y-3">
                        {(job.customerAddress || job.customerCity) && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>{[job.customerAddress, job.customerCity].filter(Boolean).join(', ')}</span>
                          </p>
                        )}

                        {job.customerNotes && (
                          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/40 p-2.5 text-xs text-slate-700 dark:text-amber-100">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block mb-0.5">
                              Customer Details / کسٹمر کی تفصیل:
                            </span>
                            {job.customerNotes}
                          </div>
                        )}

                        {job.requestedCategories && job.requestedCategories.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {job.requestedCategories.map(cat => {
                              const m = getCategoryMeta(cat);
                              return (
                                <span
                                  key={cat}
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                >
                                  {m.labelUr}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {(job.photoCount || 0) > 0 && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-semibold tabular-nums">
                              {job.photoCount} Site Verification Photos
                            </span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => openJobInBuilder(job)}
                            className="flex-1 min-h-[40px] bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 cursor-pointer"
                          >
                            <Ruler className="w-3.5 h-3.5" />
                            <span>پیمائش و بل کھولیں</span>
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openJobInBuilder(job, { focusPhotos: true })}
                            className="min-h-[40px] px-3 text-xs font-bold gap-1.5 border-amber-500/40 hover:bg-amber-500/10 cursor-pointer"
                            title="Upload site camera photos for billing verification"
                          >
                            <Camera className="w-3.5 h-3.5 text-amber-600" />
                            <span>Photos{(job.photoCount || 0) > 0 ? ` (${job.photoCount})` : ''}</span>
                          </Button>

                          <a
                            href={`tel:${job.customerPhone}`}
                            className="inline-flex items-center justify-center h-9 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>

                          <a
                            href={`https://wa.me/${waPhone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center h-9 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                            title="WhatsApp Customer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ON-SITE MEASUREMENT & ONLINE BILL BUILDER */}
        {activeTab === 'builder' && (
          <div className="space-y-5">
            {!activeJob ? (
              <Card className="p-10 text-center space-y-4">
                <Ruler className="w-12 h-12 text-amber-500 mx-auto" />
                <h3 className="font-bold text-lg">پہلے کوئی کسٹمر منتخب کریں یا نیا شامل کریں</h3>
                <div className="flex items-center justify-center gap-3">
                  <Button variant="outline" onClick={() => setActiveTab('visits')} className="cursor-pointer">
                    کسٹمر لسٹ دیکھیں
                  </Button>
                  <Button
                    onClick={() => setIsNewCustomerOpen(true)}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    + نیا سائٹ کسٹمر
                  </Button>
                </div>
              </Card>
            ) : (
              <>
                {/* Print Header (only visible when printing) */}
                <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <h1 className="text-2xl font-black tracking-tight">STONE EXPERT</h1>
                      <p className="text-xs">Plot # 375-A, Potohar Road, I-9/3, Islamabad • stoneexpert.net</p>
                      <p className="text-xs font-bold mt-1">
                        Representative: {rep.nameEn} ({rep.phone})
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-bold">ON-SITE MEASUREMENT & QUOTATION</p>
                      <p>Ref: {activeJob.id}</p>
                      <p>Date: {new Date().toLocaleDateString()}</p>
                    </div>
                  </div>
                </div>

                {/* Customer Info & Submitted Requirements Card */}
                <Card className="border-amber-500/40 bg-white dark:bg-slate-900 shadow-sm">
                  <CardContent className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
                          Active Customer Site Visit • {activeJob.id}
                        </span>
                        <h2 className="text-lg sm:text-xl font-black mt-0.5">{activeJob.customerName}</h2>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-1">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {activeJob.customerPhone}
                          </span>
                          {activeJob.customerAddress && (
                            <>
                              <span>•</span>
                              <span>{activeJob.customerAddress}</span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 print:hidden">
                        <select
                          value={activeJob.status}
                          onChange={e =>
                            setActiveJob({ ...activeJob, status: e.target.value as SiteVisitJobStatus })
                          }
                          className="h-9 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-bold"
                        >
                          {Object.entries(STATUS_META).map(([key, val]) => (
                            <option key={key} value={key}>
                              {val.labelEn} ({val.labelUr})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {activeJob.customerNotes && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 p-3 text-xs">
                        <strong className="text-amber-800 dark:text-amber-300">
                          کسٹمر کی بھیجی گئی تفصیل (Customer Requirements):{' '}
                        </strong>
                        <span>{activeJob.customerNotes}</span>
                      </div>
                    )}

                    {/* Quick Add Section Buttons (Window, Stairs, Flooring, Feature Walls, Kitchen, Vanity, Simple) */}
                    <div className="space-y-2 print:hidden">
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        سائٹ پر پیمائش کا نیا حصہ شامل کریں (Add Measurement Category):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {MEASUREMENT_CATEGORIES.map(cat => (
                          <Button
                            key={cat.id}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleAddSection(cat.id)}
                            className="h-8 text-xs font-bold border-amber-500/40 hover:bg-amber-500/10 hover:border-amber-500 cursor-pointer gap-1"
                          >
                            <Plus className="w-3.5 h-3.5 text-amber-600" />
                            <span>{cat.labelUr}</span>
                          </Button>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Calculator — the SAME compact calculator customers use.
                    Each save adds one item to the bill below, automatically.
                    Rate comes from the live catalog; the rep cannot change
                    the rate or the wastage. */}
                <Card className="border-amber-500/40 bg-white dark:bg-slate-900 shadow-sm print:hidden">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-base font-black flex items-center gap-2">
                      <Ruler className="w-4 h-4 text-amber-600" />
                      کیلکولیٹر سے بل بنائیں (Calculator — جیسا گاہک استعمال کرتا ہے)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      ماربل اور سائز چنیں — جیسے ہی آپ آئٹم محفوظ کرتے ہیں، وہ نیچے بل میں خود شامل ہو جاتا ہے۔ ریٹ ایپ کے کیٹلاگ سے لگتا ہے، آپ ریٹ یا ویسٹیج نہیں بدل سکتے۔
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-0 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-bold text-slate-500">ماربل / پتھر (Marble)</Label>
                        <select
                          value={calcMarbleId}
                          onChange={e => {
                            setCalcMarbleId(e.target.value);
                            setCalcVariantId('');
                          }}
                          className="h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold"
                        >
                          <option value="">-- ماربل چنیں --</option>
                          {marbles.map(m => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.materialType})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-bold text-slate-500">
                          سائز / موٹائی (Size — ریٹ اسی سے لگتا ہے)
                        </Label>
                        <select
                          value={calcVariant?.id || ''}
                          onChange={e => setCalcVariantId(e.target.value)}
                          disabled={calcPricedVariants.length === 0}
                          className="h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold disabled:opacity-50"
                        >
                          {calcPricedVariants.length === 0 ? (
                            <option value="">اس ماربل کا ریٹ نہیں ہے</option>
                          ) : (
                            calcPricedVariants.map(v => (
                              <option key={v.id} value={v.id}>
                                {v.size}
                                {v.thickness ? ` (${v.thickness})` : ''} — PKR{' '}
                                {Number(v.price).toLocaleString()}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>
                    {calcMarble && calcVariant ? (
                      <CompactCalculator
                        marble={calcMarble}
                        variant={calcVariant}
                        onSave={handleCalculatorSave}
                        onCancel={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                      />
                    ) : (
                      <p className="text-xs text-slate-500 rounded-lg bg-slate-50 dark:bg-slate-900 border border-dashed p-3">
                        پہلے اوپر سے ماربل اور سائز چنیں — جس ماربل کا ریٹ نہیں لگا، وہ یہاں نہیں آئے گا۔
                      </p>
                    )}
                  </CardContent>
                </Card>

                {/* Bill items — the A4 bill, built automatically as items
                    are added (calculator above, or the site measurements
                    below). */}
                <Card className="border-slate-200 dark:border-slate-800">
                  <CardHeader className="p-4 pb-2 flex flex-row items-start sm:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base font-black">بل کے آئٹم (Bill Items — خود بنتا ہے)</CardTitle>
                      <CardDescription className="text-xs">
                        کیلکولیٹر سے یا نیچے سائٹ پیمائش سے جو بھی شامل کریں گے، وہ یہاں آ جائے گا۔ نیچے "A4 بل دیکھیں" سے مکمل بل ملے گا۔
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={billRequirements.length === 0}
                      onClick={() => openBillDialog(activeJob)}
                      className="h-9 gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>A4 بل دیکھیں</span>
                    </Button>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    {billRequirements.length === 0 ? (
                      <p className="text-xs text-slate-500 rounded-lg bg-slate-50 dark:bg-slate-900 border border-dashed p-3">
                        ابھی بل خالی ہے — اوپر کیلکولیٹر سے آئٹم شامل کریں، یا نیچے سائٹ پیمائش لکھیں۔
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {billRequirements.map((req, idx) => {
                          const isConverted = Boolean((req.details as any)?.repConvertedSectionId);
                          const reqBill = billTotals.reqBills[idx];
                          return (
                            <div
                              key={`${req.id}-${idx}`}
                              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">
                                  {idx + 1}. {reqBill?.materialName || req.marble?.name || req.name}
                                  {reqBill?.variantLabel ? ` (${reqBill.variantLabel})` : ''}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {reqBill ? `${reqBill.grossSqFt} Sq.Ft` : ''} · ریٹ PKR{' '}
                                  {(reqBill?.rate || 0).toLocaleString()}/sqft
                                  {isConverted ? ' · سائٹ پیمائش' : ' · کیلکولیٹر'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs font-black">
                                  PKR {(reqBill?.total || req.total || 0).toLocaleString()}
                                </span>
                                {!isConverted && (
                                  <>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setEditingRequirementId(req.id)}
                                      className="h-7 px-2 text-[11px] cursor-pointer"
                                    >
                                      بدلیں
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleRemoveRequirement(req.id)}
                                      className="h-7 px-2 text-[11px] text-red-600 cursor-pointer"
                                    >
                                      حذف
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-900 border px-3 py-2 space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span>مٹیریل (Material)</span>
                            <span className="font-bold">PKR {billTotals.materialTotal.toLocaleString()}</span>
                          </div>
                          {billTotals.edgeTotal > 0 && (
                            <div className="flex justify-between">
                              <span>تکّر / ایج پروفائلنگ (Edge)</span>
                              <span className="font-bold">PKR {billTotals.edgeTotal.toLocaleString()}</span>
                            </div>
                          )}
                          {billTotals.extrasTotal > 0 && (
                            <div className="flex justify-between">
                              <span>اضافی چارجز (Extras)</span>
                              <span className="font-bold">PKR {billTotals.extrasTotal.toLocaleString()}</span>
                            </div>
                          )}
                          {billTotals.labourTotal > 0 && (
                            <div className="flex justify-between">
                              <span>مزدوری / فکسنگ (Labour)</span>
                              <span className="font-bold">PKR {billTotals.labourTotal.toLocaleString()}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>ڈیلیوری ({billTotals.trips} ٹرپ × PKR 6,000)</span>
                            <span className="font-bold">PKR {billTotals.delivery.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between border-t pt-1 text-sm">
                            <span className="font-black">کل رقم (Grand Total)</span>
                            <span className="font-black">PKR {billTotals.grandTotal.toLocaleString()}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Site Verification Camera & Multi-Photo Upload Section */}
                <div ref={photoSectionRef} className="scroll-mt-28">
                  <SiteVisitCameraUploader
                    jobId={activeJob.id}
                    representativeId={rep.id}
                    representativeName={rep.nameEn}
                    photos={activeJobPhotos}
                    loading={loadingPhotos}
                    onPhotosChange={nextPhotos => {
                      setActiveJobPhotos(nextPhotos);
                      setActiveJob(prev =>
                        prev ? { ...prev, photoCount: nextPhotos.length } : prev
                      );
                      setJobs(prev =>
                        prev.map(j =>
                          j.id === activeJob.id ? { ...j, photoCount: nextPhotos.length } : j
                        )
                      );
                    }}
                    uploadedBy="representative"
                  />
                </div>

                {/* Measurement Sections List */}
                <div className="space-y-4">
                  {activeJob.siteMeasurements.map((sec, sIdx) => (
                    <Card key={sec.id} className="overflow-hidden border-slate-200 dark:border-slate-800">
                      <CardHeader className="p-4 bg-slate-100/80 dark:bg-slate-900 border-b flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 flex-1">
                          <span className="w-7 h-7 rounded-lg bg-amber-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                            {sIdx + 1}
                          </span>
                          <Input
                            value={sec.title}
                            onChange={e => handleUpdateSection(sec.id, { title: e.target.value })}
                            className="font-bold text-sm h-9 bg-white dark:bg-slate-950"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 print:hidden">
                          {/* Unit Switch */}
                          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-950">
                            <button
                              type="button"
                              onClick={() => handleChangeSectionUnit(sec.id, 'inches')}
                              className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                sec.unit === 'inches'
                                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                                  : 'text-slate-500'
                              }`}
                            >
                              Inches (انچ)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleChangeSectionUnit(sec.id, 'feet')}
                              className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                sec.unit === 'feet'
                                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950'
                                  : 'text-slate-500'
                              }`}
                            >
                              Feet (فٹ)
                            </button>
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveSection(sec.id)}
                            className="h-8 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </CardHeader>

                      <CardContent className="p-4 space-y-4">
                        {/* Material, Rate & Wastage Row */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                          <div className="sm:col-span-2 space-y-1">
                            <Label className="text-[11px] font-bold text-slate-500">
                              ماربل / پتھر منتخب کریں (Material)
                            </Label>
                            <div className="flex gap-2">
                              <select
                                value={sec.materialId || ''}
                                onChange={e => handleSelectMarbleForSection(sec.id, e.target.value)}
                                className="h-9 flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold print:hidden"
                              >
                                <option value="">-- Select from Catalog --</option>
                                {marbles.map(m => (
                                  <option key={m.id} value={m.id}>
                                    {m.name} ({m.materialType})
                                  </option>
                                ))}
                              </select>
                              <Input
                                value={sec.materialName}
                                onChange={e => handleUpdateSection(sec.id, { materialName: e.target.value })}
                                placeholder="Material name"
                                className="h-9 flex-1 text-xs font-semibold"
                              />
                            </div>
                          </div>

                          {/* Rate is locked for representatives: it always comes
                              from the app catalog marble picked above — a rep
                              cannot type a different rate. */}
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-slate-500">
                              Rate (PKR / Sq.Ft) · ریٹ — ایپ کے کیٹلاگ سے
                            </Label>
                            <div className="h-9 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-2.5 flex items-center text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
                              {sec.ratePerSqFt > 0
                                ? `PKR ${Number(sec.ratePerSqFt).toLocaleString()} / sq.ft`
                                : 'ریٹ نہیں ہے — ماربل چنیں'}
                            </div>
                            <p className="text-[10px] text-slate-400">
                              ریٹ نمائندہ نہیں بدل سکتا — پتھر چنیں، ریٹ خود لگ جائے گا۔
                            </p>
                          </div>

                          {/* Wastage is locked too: it is an admin setting,
                              not something a rep edits on site. */}
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-slate-500">
                              Wastage % (ویسٹیج) — ایڈمن کی ترتیب سے
                            </Label>
                            <div className="h-9 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-2.5 flex items-center text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
                              {Number(sec.wastagePercent || 0)}%
                            </div>
                            <p className="text-[10px] text-slate-400">
                              ویسٹیج نمائندہ نہیں بدل سکتا۔
                            </p>
                          </div>
                        </div>

                        {/* Measurement Rows Table */}
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b text-[11px] text-slate-500 uppercase">
                              <tr>
                                <th className="p-2 text-left">Item / Location</th>
                                <th className="p-2 text-center w-24">
                                  Width ({sec.unit === 'inches' ? 'in' : 'ft'})
                                </th>
                                <th className="p-2 text-center w-24">
                                  Length ({sec.unit === 'inches' ? 'in' : 'ft'})
                                </th>
                                <th className="p-2 text-center w-20">Qty</th>
                                <th className="p-2 text-right w-24">Sq.Ft</th>
                                <th className="p-2 w-10 print:hidden" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {sec.rows.map(row => (
                                <tr key={row.id}>
                                  <td className="p-1.5">
                                    <Input
                                      value={row.label}
                                      onChange={e =>
                                        handleUpdateRow(sec.id, row.id, { label: e.target.value })
                                      }
                                      className="h-8 text-xs"
                                    />
                                  </td>
                                  <td className="p-1.5">
                                    <Input
                                      type="number"
                                      step="any"
                                      min={0}
                                      value={row.width}
                                      onChange={e =>
                                        handleUpdateRow(sec.id, row.id, {
                                          width: Number(e.target.value) || 0
                                        })
                                      }
                                      className="h-8 text-xs text-center font-mono"
                                    />
                                  </td>
                                  <td className="p-1.5">
                                    <Input
                                      type="number"
                                      step="any"
                                      min={0}
                                      value={row.length}
                                      onChange={e =>
                                        handleUpdateRow(sec.id, row.id, {
                                          length: Number(e.target.value) || 0
                                        })
                                      }
                                      className="h-8 text-xs text-center font-mono"
                                    />
                                  </td>
                                  <td className="p-1.5">
                                    <Input
                                      type="number"
                                      min={1}
                                      value={row.qty}
                                      onChange={e =>
                                        handleUpdateRow(sec.id, row.id, {
                                          qty: Math.max(0, Number(e.target.value) || 0)
                                        })
                                      }
                                      className="h-8 text-xs text-center font-mono"
                                    />
                                  </td>
                                  <td className="p-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                                    {row.sqFt.toFixed(2)}
                                  </td>
                                  <td className="p-1.5 text-center print:hidden">
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveRow(sec.id, row.id)}
                                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleAddRow(sec.id)}
                            className="h-8 text-xs gap-1 w-fit print:hidden cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>نئی لائن شامل کریں (Add Row)</span>
                          </Button>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-1.5">
                              <Label className="text-[11px] text-slate-500 whitespace-nowrap">
                                Extra (Polish/Latak/Fixing):
                              </Label>
                              <Input
                                type="number"
                                min={0}
                                value={sec.extraCharges}
                                onChange={e =>
                                  handleUpdateSection(sec.id, {
                                    extraCharges: Number(e.target.value) || 0
                                  })
                                }
                                className="h-8 w-28 text-xs font-mono"
                              />
                            </div>

                            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 px-3 py-1.5 text-right">
                              <span className="text-[10px] text-slate-500 block">
                                Net: {sec.totalSqFt} → Final (+{sec.wastagePercent}%):{' '}
                                <strong>{sec.finalSqFt} Sq.Ft</strong>
                              </span>
                              <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                                Subtotal: PKR {sec.subtotal.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {/* Grand Total & Action Footer */}
                <Card className="border-2 border-amber-500 bg-slate-900 text-white shadow-xl">
                  <CardContent className="p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs uppercase tracking-widest text-amber-400 font-bold">
                        Grand Total Site Bill • کل آن لائن بل
                      </p>
                      <div className="flex flex-wrap items-baseline gap-4">
                        <span className="text-3xl font-black text-white">
                          PKR {activeJob.grandTotalPKR.toLocaleString()}
                        </span>
                        <span className="text-sm font-bold text-slate-300">
                          ({activeJob.grandTotalSqFt.toLocaleString()} Sq.Ft across{' '}
                          {activeJob.siteMeasurements.length} sections
                          {(activeJob.requirements?.length || 0) > 0
                            ? ` + ${activeJob.requirements!.length} calculator item${activeJob.requirements!.length === 1 ? '' : 's'}`
                            : ''}
                          )
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">
                        ڈیلیوری: {billTotals.trips} ٹرپ × PKR 6,000 = PKR {billTotals.delivery.toLocaleString()} •
                        قسطیں: 70% PKR {Math.round(activeJob.grandTotalPKR * 0.7).toLocaleString()} • 20% PKR{' '}
                        {Math.round(activeJob.grandTotalPKR * 0.2).toLocaleString()} • 10% PKR{' '}
                        {Math.round(activeJob.grandTotalPKR * 0.1).toLocaleString()}
                      </p>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer print:hidden">
                        <input
                          type="checkbox"
                          checked={syncToMainOrders}
                          onChange={e => setSyncToMainOrders(e.target.checked)}
                          className="rounded accent-amber-500"
                        />
                        <span>مین ایڈمن پینل اور آرڈرز لسٹ میں بھی خودکار سنک کریں (Sync to Main Admin Panel)</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto print:hidden">
                      <Button
                        type="button"
                        onClick={() => openBillDialog(activeJob)}
                        disabled={billRequirements.length === 0}
                        className="flex-1 lg:flex-initial bg-white hover:bg-slate-100 text-slate-950 font-black gap-2 h-11 px-5 cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        <span>A4 بل دیکھیں</span>
                      </Button>

                      <Button
                        type="button"
                        onClick={handleSaveBill}
                        disabled={savingBill}
                        className="flex-1 lg:flex-initial bg-amber-500 hover:bg-amber-400 text-slate-950 font-black gap-2 h-11 px-5 cursor-pointer"
                      >
                        {savingBill ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>محفوظ کریں اور ایڈمن کو بھیجیں</span>
                      </Button>

                      <a
                        href={buildWhatsAppQuotationUrl(activeJob)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>WhatsApp Quote</span>
                      </a>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 bg-slate-800 border-slate-700 text-white hover:bg-slate-700 gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Print</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        )}

        {/* TAB 3: MY SAVED BILLS */}
        {activeTab === 'bills' && (
          <div className="space-y-3">
            {savedBills.length === 0 ? (
              <Card className="p-10 text-center space-y-2 border-dashed border-2">
                <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="font-bold">ابھی کوئی محفوظ بل موجود نہیں</p>
                <p className="text-xs text-slate-500">
                  جب آپ کسی کسٹمر کی سائٹ پیمائش کر کے بل محفوظ کریں گے تو وہ یہاں اور مین ایڈمن پینل دونوں میں محفوظ رہے گا۔
                </p>
              </Card>
            ) : (
              savedBills.map(bill => (
                <Card key={bill.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-amber-600">{bill.id}</span>
                      <Badge variant="outline" className={`text-[10px] ${STATUS_META[bill.status].color}`}>
                        {STATUS_META[bill.status].labelEn}
                      </Badge>
                      {bill.linkedOrderId && (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px]">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Synced to Main Admin
                        </Badge>
                      )}
                    </div>
                    <h4 className="font-extrabold text-base">{bill.customerName}</h4>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {bill.customerPhone} · {bill.customerAddress || bill.customerCity || 'On-Site'} ·{' '}
                      {bill.siteMeasurements.length} sections ({bill.grandTotalSqFt} Sq.Ft)
                      {(bill.photoCount || 0) > 0 ? ` · ${bill.photoCount} Site Photos` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                        PKR {bill.grandTotalPKR.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(bill.updatedAt).toLocaleDateString()}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openBillDialog(bill)}
                      className="font-bold gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      A4 بل
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openJobInBuilder(bill)}
                      className="font-bold cursor-pointer"
                    >
                      Open / Edit
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteJob(bill.id)}
                      className="text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}

        {/* My Customer Cards — only cards Sir assigned to this rep (or that
            this rep brought). Full order/bill details, but NO audit and NO
            profit/loss: those stay with Sir in the admin panel. */}
        {activeTab === 'cards' && (
          <div className="space-y-3">
            <Card className="p-4 bg-amber-500/5 border-amber-500/30">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                میرے کسٹمر کارڈ — یہ وہ کسٹمر ہیں جو آپ کے پاس ہیں (سر نے آپ کو دیے ہیں یا آپ خود لے کر آئے ہیں)۔
                کارڈ کھولیں تو اس کسٹمر کے سب آرڈر اور بل پوری تفصیل کے ساتھ دکھیں گے۔
              </p>
            </Card>
            {cardsLoading ? (
              <p className="text-sm text-slate-500">کارڈ لوڈ ہو رہے ہیں…</p>
            ) : myCards.length === 0 ? (
              <Card className="p-10 text-center space-y-2 border-dashed border-2">
                <IdCard className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="font-bold">ابھی کوئی کسٹمر کارڈ آپ کو نہیں دیا گیا</p>
                <p className="text-xs text-slate-500">
                  جب سر آپ کو کسی کسٹمر کا کارڈ دیں گے، یا آپ خود کوئی نیا کسٹمر لائیں گے، تو وہ یہاں دکھے گا۔
                </p>
              </Card>
            ) : (
              myCards.map(card => (
                <Card key={card.key} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-extrabold text-base">{card.name}</h4>
                    <span className="text-xs text-slate-500 tabular-nums">{card.phone || 'فون نہیں'}</span>
                    <span className="ml-auto text-sm font-bold tabular-nums">
                      {card.totalOrders} آرڈر · PKR {(card.totalSpent || 0).toLocaleString()}
                    </span>
                  </div>
                  {card.address || card.city ? (
                    <p className="text-xs text-slate-500">{[card.address, card.city].filter(Boolean).join(' · ')}</p>
                  ) : null}
                  <ul className="space-y-2">
                    {card.entries.map(e => (
                      <li key={`${e.kind}-${e.id}`} className="rounded-lg border p-2.5 text-sm flex flex-wrap items-center gap-2">
                        <span className="font-bold">{e.marbleName}</span>
                        <Badge variant="outline" className={SOURCE_BADGE_CLASS[e.source]}>{SOURCE_LABELS[e.source].ur}</Badge>
                        <span className="ml-auto tabular-nums font-semibold">PKR {(e.totalPrice || 0).toLocaleString()}</span>
                        <span className="text-xs text-slate-500">
                          {e.date ? new Date(e.date).toLocaleDateString() : ''} · {e.status}
                        </span>
                        {e.kind === 'rep-job' && e.job && (
                          <Button size="sm" variant="outline" onClick={() => openJobInBuilder(e.job!)} className="font-bold cursor-pointer">
                            کھولیں / ایڈٹ کریں
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              ))
            )}
          </div>
        )}
      </main>

      {/* New Direct Site Customer Modal */}
      <Dialog open={isNewCustomerOpen} onOpenChange={setIsNewCustomerOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>نیا سائٹ کسٹمر شامل کریں (Add On-Site Customer)</DialogTitle>
            <DialogDescription>
              یہ کسٹمر صرف آپ کے پورٹل ({rep.nameEn}) اور مین ایڈمن پینل میں محفوظ ہو گا۔
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">کسٹمر کا نام (Customer Name) *</Label>
                <Input
                  value={newCustomer.customerName}
                  onChange={e => setNewCustomer({ ...newCustomer, customerName: e.target.value })}
                  placeholder="e.g. Tariq Mehmood"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">فون / واٹس ایپ (Phone) *</Label>
                <Input
                  value={newCustomer.customerPhone}
                  onChange={e => setNewCustomer({ ...newCustomer, customerPhone: e.target.value })}
                  placeholder="0300-1234567"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">سائٹ کا پتہ (Site Address)</Label>
                <Input
                  value={newCustomer.customerAddress}
                  onChange={e => setNewCustomer({ ...newCustomer, customerAddress: e.target.value })}
                  placeholder="House # 14, Sector D, DHA Phase 2"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">شہر (City)</Label>
                <Input
                  value={newCustomer.customerCity}
                  onChange={e => setNewCustomer({ ...newCustomer, customerCity: e.target.value })}
                  placeholder="Islamabad / Rawalpindi"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">کس کام کی پیمائش کرنی ہے؟ (Work Categories)</Label>
              <div className="flex flex-wrap gap-1.5">
                {MEASUREMENT_CATEGORIES.map(cat => {
                  const selected = newCustomer.requestedCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setNewCustomer(prev => ({
                          ...prev,
                          requestedCategories: selected
                            ? prev.requestedCategories.filter(c => c !== cat.id)
                            : [...prev.requestedCategories, cat.id]
                        }))
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                        selected
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {cat.labelUr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">کسٹمر کی تفصیل / نوٹس (Customer Notes)</Label>
              <textarea
                rows={3}
                value={newCustomer.customerNotes}
                onChange={e => setNewCustomer({ ...newCustomer, customerNotes: e.target.value })}
                placeholder="مثلاً: 10 مرلہ گھر کی سیڑھی، کھڑکیاں، فلورنگ اور فیچر وال کی پیمائش..."
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-2.5 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNewCustomerOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateDirectCustomer}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>شامل کریں اور پیمائش شروع کریں</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* A4 Bill — the ONE shared bill design (StoneExpertBill), the same
          bill Sir sees in admin. VIEW here, DOWNLOAD as PDF, SHARE with
          anyone, or PRINT. No payment numbers, ever. */}
      <Dialog open={isBillDialogOpen} onOpenChange={setIsBillDialogOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden print:max-w-none print:w-auto print:max-h-none print:border-none print:p-0 print:shadow-none print:bg-white print:static print:overflow-visible">
          <DialogHeader className="p-4 pb-3 border-b shrink-0 print:hidden">
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-600" />
              A4 بل — {billJob?.customerName || 'کسٹمر'} ({billJob?.id})
            </DialogTitle>
            <DialogDescription>
              مکمل تفصیلی بل — سر کے بل کے ڈیزائن کے مطابق۔ نیچے سے PDF ڈاؤن لوڈ کریں، کسی کو بھی شیئر کریں، یا پرنٹ کریں۔
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-100 dark:bg-slate-950 print:overflow-visible print:p-0 print:bg-white">
            {billJob && (
              <div ref={billRef} className="bg-white shadow-sm print:shadow-none">
                <StoneExpertBill
                  name={billJob.customerName}
                  phone={billJob.customerPhone}
                  address={billJob.customerAddress || billJob.customerCity || 'On-Site'}
                  details={billJob.id}
                  date={billJob.createdAt || new Date().toISOString()}
                  requirements={dialogRequirements}
                  letterheadUrl={letterheadUrl}
                  total={billJob.grandTotalPKR}
                  deliveryCost={billJob.deliveryCost || 0}
                  subTotal={dialogRequirements.reduce((a, r) => a + (r.total || 0), 0)}
                />
              </div>
            )}
          </div>

          <DialogFooter className="p-4 border-t shrink-0 flex flex-wrap gap-2 print:hidden">
            <Button type="button" variant="outline" onClick={handlePrintBill} className="gap-1.5 cursor-pointer">
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadBillPdf}
              disabled={downloadingBillPdf || !billJob}
              className="gap-1.5 cursor-pointer"
            >
              {downloadingBillPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>PDF ڈاؤن لوڈ کریں</span>
            </Button>
            <Button
              type="button"
              onClick={handleShareBill}
              disabled={sharingBill || !billJob}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold gap-1.5 cursor-pointer"
            >
              {sharingBill ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>شیئر کریں</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsBillDialogOpen(false)}
              className="cursor-pointer"
            >
              بند کریں
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit one calculator item — the SAME compact calculator, locked to
          that item's type and pre-filled with its saved sizes. Rate and
          wastage stay locked (live catalog / admin rule). */}
      {editingRequirement && editingRequirement.marble && editingRequirement.variant && (
        <Dialog open onOpenChange={open => { if (!open) setEditingRequirementId(null); }}>
          <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>آئٹم بدلیں — {editingRequirement.marble.name}</DialogTitle>
              <DialogDescription>
                سائز یا ڈیزائن بدلیں — ریٹ اور ویسٹیج نہیں بدل سکتے۔
              </DialogDescription>
            </DialogHeader>
            <CompactCalculator
              marble={editingRequirement.marble}
              variant={editingRequirement.variant}
              lockedType={editingRequirement.type as CompactCalcTab}
              initialState={editingRequirement.details}
              onSave={handleCalculatorEditSave}
              onCancel={() => setEditingRequirementId(null)}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
