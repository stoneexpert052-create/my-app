'use client';

export const dynamic = "force-dynamic";

import React, { useState, useEffect, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useUser, useAuth } from '@/firebase';
import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { 
  getSupplierById, 
  saveSupplier, 
  submitSupplierProposal, 
  getSupplierProposals,
  getSupplierRateRequests,
  submitSupplierRateRequest,
  verifySupplierPassword,
  getFixingMaterials,
  getSupplierRatePhotos,
  addSupplierRatePhoto,
  getMarbles,
  processImageFile,
  Supplier, 
  SupplierRate,
  SupplierProposal,
  SupplierRateRequest,
  SupplierRatePhoto,
  APP_PRODUCT_CATEGORIES,
  getHomepageConfig
} from '@/lib/admin-actions';
import {
  CatalogImageRef,
  THICKNESS_OPTIONS,
  extractThicknessFromRate,
  parseStoneNameAndSize
} from '@/components/supplier-rate-sheet-matrix';
import { SupplierCuttingOptimizer } from '@/components/supplier-cutting-optimizer';
import { 
  Check, 
  Loader2, 
  Sparkles, 
  Upload, 
  Plus, 
  FileText, 
  Phone, 
  MapPin, 
  Mail, 
  DollarSign,
  AlertCircle,
  Package,
  CheckCircle,
  XCircle,
  Clock,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Pause,
  Play,
  ShieldCheck,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  Building2,
  Camera,
  Image as ImageIcon,
  Send,
  Edit,
  X,
  Scissors
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { Icons } from '@/components/icons';
import { useToast } from '@/hooks/use-toast';

function getDefaultUnitForCategory(category: string): string {
  const cat = category.toLowerCase();
  if (cat.includes('abrasive')) return 'Pieces';
  if (cat.includes('chemical') || cat === 'liters') return 'Liters';
  if (cat.includes('adhesive') || cat.includes('glue') || cat === 'kilograms') return 'Kilograms';
  if (cat.includes('tool') || cat === 'units') return 'Units';
  if (cat.includes('tile') || cat.includes('piece') || cat.includes('ceramic')) return 'Square feet';
  if (cat.includes('expert') || cat.includes('team') || cat.includes('fixing')) return 'Square feet';
  if (cat.includes('meter')) return 'Square meters';
  return 'Square feet'; // default for marble, granite, etc.
}

export default function SupplierPortalPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 text-indigo-500 animate-spin" />
        <span className="text-sm font-semibold tracking-wider text-slate-400 font-mono">Loading Secure Portal...</span>
      </div>
    }>
      <SupplierPortalContent />
    </Suspense>
  );
}

function SupplierPortalContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const rawId = params?.id as string;
  const id = rawId ? decodeURIComponent(rawId).trim() : '';
  const { toast } = useToast();
  
  const { user, loading: userLoading } = useUser();
  const auth = useAuth();
  
  // Loading & Data States
  const [loading, setLoading] = useState(true);
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [proposals, setProposals] = useState<SupplierProposal[]>([]);
  const [rateRequests, setRateRequests] = useState<SupplierRateRequest[]>([]);
  const [activeTab, setActiveTab] = useState<'products' | 'proposals' | 'cutting-optimizer'>('products');
  
  // First-time Factory Profile Onboarding (Step 1) States
  const [showFactoryOnboarding, setShowFactoryOnboarding] = useState(false);
  const [savingFactoryProfile, setSavingFactoryProfile] = useState(false);
  const [uploadingFactoryPhoto, setUploadingFactoryPhoto] = useState(false);
  const [onboardingForm, setOnboardingForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    address: '',
    factoryImageUrl: ''
  });

  // Catalog + stock photos (product list photos and name suggestions)
  const [catalogProductNames, setCatalogProductNames] = useState<string[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogImageRef[]>([]);
  const [listRatePhotos, setListRatePhotos] = useState<SupplierRatePhoto[]>([]);
  const [uploadingListRateId, setUploadingListRateId] = useState<string | null>(null);

  // NEW (Sir's spec 2026-12-07): product list view + full-screen product editor.
  const [productViewMode, setProductViewMode] = useState<'table' | 'cards'>('table');
  const [editingProduct, setEditingProduct] = useState<{ mode: 'edit' | 'new'; rate: SupplierRate | null } | null>(null);
  const [editorForm, setEditorForm] = useState({
    productName: '',
    materialType: 'Marble',
    origin: 'Local' as 'Local' | 'Imported',
    thickness: '6-Sutar',
    size: '24"',
    rate: '',
    unit: 'Square feet',
    description: '',
    imageUrl: null as string | null,
    imageFileName: '',
  });
  const [savingEditor, setSavingEditor] = useState(false);
  const [uploadingEditorPhoto, setUploadingEditorPhoto] = useState(false);

  // Password Lock States
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  // Fallback direct PIN lookup states if ID param doesn't match
  const [fallbackPinInput, setFallbackPinInput] = useState('');
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);

  // Category Filter State
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Dynamic categories synced with global settings
  const [dynamicCategories, setDynamicCategories] = useState<{ id: string; labelEn: string; labelUr: string }[]>(() => APP_PRODUCT_CATEGORIES);

  // Allowed categories list for this supplier
  const allowedCategoriesList: string[] = React.useMemo(() => {
    if (!supplier) return dynamicCategories.map(c => c.id);
    const safeAllowed = Array.isArray(supplier.allowedCategories) ? supplier.allowedCategories : [];
    const safeMaterials = Array.isArray(supplier.materialsSupplied) ? supplier.materialsSupplied : [];
    const rawAllowed = safeAllowed.length > 0
      ? safeAllowed
      : (safeMaterials.length > 0 ? safeMaterials : ['All']);
    
    if (rawAllowed.includes('All')) {
      return dynamicCategories.map(c => c.id);
    }
    return rawAllowed;
  }, [supplier, dynamicCategories]);

  const isRestrictedAccess = React.useMemo(() => {
    if (!supplier) return false;
    const rawAllowed = Array.isArray(supplier.allowedCategories) ? supplier.allowedCategories : [];
    return Boolean(rawAllowed.length > 0 && !rawAllowed.includes('All') && rawAllowed.length < dynamicCategories.length);
  }, [supplier, dynamicCategories]);

  const allowedCategoryOptions = React.useMemo(() => {
    return dynamicCategories.filter(c => {
      if (!isRestrictedAccess) return true;
      return allowedCategoriesList.some(cat => cat.toLowerCase() === c.id.toLowerCase());
    });
  }, [allowedCategoriesList, isRestrictedAccess, dynamicCategories]);

  useEffect(() => {
    if (id || searchParams?.get('pin')) {
      loadData();
    }
  }, [id, searchParams]);

  useEffect(() => {
    const catParam = searchParams?.get('category');
    if (catParam) {
      setCategoryFilter(catParam);
    }
  }, [searchParams]);

  const loadData = async () => {
    setLoading(true);
    try {
      let [supData, cfg, marblesList, fixingList] = await Promise.all([
        getSupplierById(id),
        getHomepageConfig().catch(() => null),
        getMarbles().catch(() => []),
        getFixingMaterials().catch(() => [])
      ]);

      const combinedCatalog: CatalogImageRef[] = [
        ...(marblesList || []).map((m) => ({
          id: m.id,
          name: m.name || '',
          imageUrl: m.imageUrl || (Array.isArray(m.gallery) && m.gallery[0]?.url) || ''
        })),
        ...(fixingList || []).map((f) => ({
          id: f.id,
          name: f.name || '',
          imageUrl: f.imageUrl || ''
        }))
      ];
      setCatalogProducts(combinedCatalog);

      if (combinedCatalog.length > 0) {
        const uniqueNames = Array.from(
          new Set(combinedCatalog.map(m => (m.name || '').trim()).filter(Boolean))
        ).sort();
        setCatalogProductNames(uniqueNames);
      }

      const pinParam = searchParams?.get('pin') || searchParams?.get('key') || searchParams?.get('password');

      // If supplier not found by ID, try looking up by PIN parameter
      if (!supData && pinParam) {
        const verifyRes = await verifySupplierPassword(pinParam);
        if (verifyRes.success && verifyRes.supplier) {
          supData = verifyRes.supplier;
        }
      }

      // If still not found, check if the ID in the URL is actually a PIN, phone, or name
      if (!supData && id) {
        const verifyRes = await verifySupplierPassword(id);
        if (verifyRes.success && verifyRes.supplier) {
          supData = verifyRes.supplier;
        }
      }

      if (cfg && cfg.categoryOrder && Array.isArray(cfg.categoryOrder)) {
        const list = cfg.categoryOrder.map((cat: string) => {
          const existing = APP_PRODUCT_CATEGORIES.find(c => c.id.toLowerCase() === cat.toLowerCase());
          return {
            id: cat,
            labelEn: cat,
            labelUr: existing ? existing.labelUr : cat
          };
        });
        setDynamicCategories(list);
      }

      if (supData) {
        setSupplier(supData);
        setOnboardingForm({
          name: supData.name || '',
          contactPerson: supData.contactPerson || '',
          phone: supData.phone || '',
          address: supData.address || '',
          factoryImageUrl: supData.factoryImageUrl || ''
        });
        const needsOnboarding =
          supData.profileCompleted === false ||
          (!supData.profileCompleted && (!supData.address?.trim() || !supData.factoryImageUrl));
        if (needsOnboarding) {
          setShowFactoryOnboarding(true);
        }
        const safeAllowed = Array.isArray(supData.allowedCategories) ? supData.allowedCategories : [];
        const safeMaterials = Array.isArray(supData.materialsSupplied) ? supData.materialsSupplied : [];
        const rawAllowed = safeAllowed.length > 0
          ? safeAllowed
          : (safeMaterials.length > 0 ? safeMaterials : ['All']);
        
        const fallbackCat = rawAllowed.includes('All') ? 'Marble' : (rawAllowed[0] || 'Marble');
        const catParam = searchParams?.get('category');
        const effectiveCat = (catParam && (rawAllowed.includes('All') || rawAllowed.includes(catParam))) 
          ? catParam 
          : fallbackCat;

        setCategoryFilter(rawAllowed.includes('All') ? 'All' : effectiveCat);
        
        // Auto-unlock if pin was provided in query string or session matches
        const unlockedParam = searchParams?.get('unlocked');
        if (unlockedParam === 'true') {
          setIsUnlocked(true);
        } else if (pinParam) {
          const cleanPin = pinParam.trim().toLowerCase();
          const supPass = (supData.accessPassword || '').trim().toLowerCase();
          const phoneDigits = (supData.phone || '').replace(/[^0-9]/g, '');
          if ((supPass && supPass === cleanPin) || (cleanPin.length >= 4 && phoneDigits.endsWith(cleanPin))) {
            setIsUnlocked(true);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem(`vendor_session_${supData.id}`, cleanPin);
            }
          }
        }

        // Load past proposals, rate requests, and stock photos in parallel
        const [allProps, allRateReqs, supPhotos] = await Promise.all([
          getSupplierProposals(),
          getSupplierRateRequests(),
          getSupplierRatePhotos(supData.id).catch(() => [])
        ]);
        const supProps = allProps.filter(p => p.supplierId === supData.id);
        setProposals(supProps);

        const supRateReqs = allRateReqs.filter(r => r.supplierId === supData.id);
        setRateRequests(supRateReqs);
        setListRatePhotos(supPhotos);
      }
    } catch (err) {
      console.error("Failed to load supplier portal data", err);
    } finally {
      setLoading(false);
    }
  };

  const handleFallbackLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = fallbackPinInput.trim();
    if (!query) {
      setFallbackError("براہ کرم اپنا 4 ہندسوں کا پن یا فون نمبر درج کریں۔");
      return;
    }
    setFallbackLoading(true);
    setFallbackError(null);
    try {
      const res = await verifySupplierPassword(query);
      if (res.success && res.supplier) {
        setSupplier(res.supplier);
        setIsUnlocked(true);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(`vendor_session_${res.supplier.id}`, query);
          sessionStorage.setItem('active_vendor_id', res.supplier.id);
        }
        toast({
          title: "پورٹل کامیابی سے کھل گیا! 🔓",
          description: `خوش آمدید ${res.supplier.name}۔ آپ کا پورٹل اب فعال ہے۔`
        });
      } else {
        setFallbackError(res.error || "غلط پن یا فون نمبر! براہ کرم درست پاسورڈ درج کریں یا ایڈمن سے رابطہ کریں۔");
      }
    } catch (err: any) {
      setFallbackError(err.message || "لاگ ان کے دوران خرابی پیش آئی۔");
    } finally {
      setFallbackLoading(false);
    }
  };

  // Check password unlock permissions from query params or browser session
  useEffect(() => {
    if (!supplier) return;
    const supPass = (supplier.accessPassword || '').trim().toLowerCase();
    const phoneDigits = (supplier.phone || '').replace(/[^0-9]/g, '');

    const pinParam = searchParams?.get('pin') || searchParams?.get('key') || searchParams?.get('password');
    const unlockedParam = searchParams?.get('unlocked');

    if (unlockedParam === 'true') {
      setIsUnlocked(true);
      return;
    }

    if (pinParam) {
      const cleanPin = pinParam.trim().toLowerCase();
      if ((supPass && supPass === cleanPin) || (cleanPin.length >= 4 && phoneDigits.endsWith(cleanPin))) {
        setIsUnlocked(true);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(`vendor_session_${supplier.id}`, cleanPin);
        }
        return;
      }
    }

    if (typeof window !== 'undefined') {
      const stored = sessionStorage.getItem(`vendor_session_${supplier.id}`);
      if (stored) {
        const cleanStored = stored.trim().toLowerCase();
        if (!supPass || supPass === cleanStored || (cleanStored.length >= 4 && phoneDigits.endsWith(cleanStored))) {
          setIsUnlocked(true);
          return;
        }
      }
    }
  }, [supplier, searchParams]);

  const handleUnlock = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!supplier) return;
    const cleanInput = passInput.trim().toLowerCase();
    if (!cleanInput) {
      setPassError("براہ کرم اپنا پاسورڈ یا پن درج کریں۔");
      return;
    }

    setUnlocking(true);
    setPassError(null);

    const supPass = (supplier.accessPassword || '').trim().toLowerCase();
    const phoneDigits = (supplier.phone || '').replace(/[^0-9]/g, '');

    const isMatch = (supPass && supPass === cleanInput) ||
      (cleanInput.length >= 4 && phoneDigits.endsWith(cleanInput));

    if (isMatch) {
      setIsUnlocked(true);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(`vendor_session_${supplier.id}`, cleanInput);
        sessionStorage.setItem('active_vendor_id', supplier.id);
      }
      toast({
        title: "پورٹل ان لاک ہو گیا! 🔓",
        description: `خوش آمدید ${supplier.name}۔ پورٹل اب دستیاب ہے۔`,
      });
    } else {
      setPassError("غلط پاسورڈ! براہ کرم درست پاسورڈ درج کریں یا ایڈمنسٹریٹر سے نیا پن حاصل کریں۔");
    }
    setUnlocking(false);
  };

  const handleLockPortal = () => {
    if (typeof window !== 'undefined' && supplier) {
      sessionStorage.removeItem(`vendor_session_${supplier.id}`);
      sessionStorage.removeItem('active_vendor_id');
    }
    setIsUnlocked(false);
    setPassInput('');
    toast({
      title: "پورٹل لاک ہو گیا 🔒",
      description: "آپ کی سیشن ختم کر دی گئی ہے۔ دوبارہ کھولنے کے لیے پاسورڈ درج کریں۔",
    });
  };

  // Step 1 Onboarding: Save Factory Details & Photo
  const handleSaveFactoryProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier) return;
    if (!onboardingForm.name.trim() || !onboardingForm.phone.trim() || !onboardingForm.address.trim()) {
      toast({
        variant: "destructive",
        title: "تفصیلات نامکمل ہیں",
        description: "براہ کرم فیکٹری کا نام، فون نمبر اور ایڈریس درج کریں۔"
      });
      return;
    }

    setSavingFactoryProfile(true);
    try {
      const updatedSupplier: Supplier = {
        ...supplier,
        name: onboardingForm.name.trim(),
        contactPerson: onboardingForm.contactPerson.trim(),
        phone: onboardingForm.phone.trim(),
        address: onboardingForm.address.trim(),
        factoryImageUrl: onboardingForm.factoryImageUrl || '',
        profileCompleted: true
      };
      const res = await saveSupplier(updatedSupplier);
      if (res.success) {
        setSupplier(updatedSupplier);
        setShowFactoryOnboarding(false);
        setActiveTab('products');
        toast({
          title: "فیکٹری پروفائل محفوظ ہو گئی! ✅",
          description: "اب آپ اپنے مٹیریل، ریٹ اور تصاویر شامل کر کے سبمٹ کر سکتے ہیں۔"
        });
      } else {
        toast({
          variant: "destructive",
          title: "محفوظ کرنے میں خرابی",
          description: res.error || "براہ کرم دوبارہ کوشش کریں۔"
        });
      }
    } finally {
      setSavingFactoryProfile(false);
    }
  };

  // NEW (Sir's spec 2026-12-07): open the full-screen product editor.
  // null = brand-new product; a rate = edit that existing product.
  const openEditor = (rate: SupplierRate | null) => {
    if (!rate) {
      const cat = categoryFilter !== 'All' ? categoryFilter : (allowedCategoriesList[0] || 'Marble');
      setEditorForm({
        productName: '',
        materialType: cat,
        origin: 'Local',
        thickness: '6-Sutar',
        size: '24"',
        rate: '',
        unit: getDefaultUnitForCategory(cat),
        description: '',
        imageUrl: null,
        imageFileName: '',
      });
      setEditingProduct({ mode: 'new', rate: null });
      return;
    }
    const parsed = parseStoneNameAndSize(rate);
    setEditorForm({
      productName: parsed.baseName,
      materialType: rate.materialType || 'Marble',
      origin: 'Local',
      thickness: parsed.thickness,
      size: parsed.sizeSlot,
      rate: String(rate.rate ?? ''),
      unit: rate.unit || 'Square feet',
      description: '',
      imageUrl: resolveSimpleCardPhoto(rate).url,
      imageFileName: '',
    });
    setEditingProduct({ mode: 'edit', rate });
  };

  // Editor photo upload — compressed, then (for an existing product) also
  // saved straight into the supplier_rate_photos gallery.
  const handleEditorPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingEditorPhoto(true);
    try {
      const compressed = await processImageFile(files[0]);
      setEditorForm(prev => ({ ...prev, imageUrl: compressed, imageFileName: files[0].name }));
      if (editingProduct?.mode === 'edit' && editingProduct.rate && supplier) {
        const parsed = parseStoneNameAndSize(editingProduct.rate);
        await addSupplierRatePhoto({
          supplierId: supplier.id,
          supplierName: supplier.name,
          baseName: parsed.baseName,
          sizeSlot: parsed.sizeSlot,
          thickness: parsed.thickness,
          materialId: editingProduct.rate.materialId,
          imageUrl: compressed,
          uploadedBy: 'supplier',
        }).catch(() => null);
        const refreshed = await getSupplierRatePhotos(supplier.id).catch(() => listRatePhotos);
        setListRatePhotos(refreshed);
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'تصویر اپلوڈ نہیں ہو سکی',
        description: err.message || 'براہ کرم دوبارہ کوشش کریں۔',
      });
    } finally {
      setUploadingEditorPhoto(false);
    }
  };

  // Save the editor — approval flow UNCHANGED:
  // new product -> proposal to admin; existing rate change -> rate request
  // to admin; photo / unit change -> saved directly on the rate record.
  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier || !editingProduct) return;
    const name = editorForm.productName.trim();
    const rateNum = Number(editorForm.rate);
    if (!name) {
      toast({
        variant: 'destructive',
        title: 'پروڈکٹ کا نام ضروری ہے',
        description: 'براہ کرم پتھر / پروڈکٹ کا نام درج کریں۔',
      });
      return;
    }
    if (!rateNum || rateNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'صحیح ریٹ درج کریں',
        description: 'ریٹ صفر سے زیادہ ہونا چاہیے۔',
      });
      return;
    }
    if (
      editingProduct.mode === 'new' &&
      isRestrictedAccess &&
      !allowedCategoriesList.some(cat => cat.toLowerCase() === editorForm.materialType.toLowerCase())
    ) {
      toast({
        variant: 'destructive',
        title: 'Category Access Restricted / رسائی محدود ہے',
        description: `آپ صرف مجاز کیٹگریز (${allowedCategoriesList.join(', ')}) میں آئٹم اپلوڈ کر سکتے ہیں۔`,
      });
      return;
    }
    setSavingEditor(true);
    try {
      if (editingProduct.mode === 'new') {
        const isStone = !['Abrasive', 'Chemical', 'Adhesive', 'Tool'].includes(editorForm.materialType);
        const res = await submitSupplierProposal({
          supplierId: supplier.id,
          supplierName: supplier.name,
          productName: name,
          materialType: editorForm.materialType,
          origin: editorForm.origin,
          thickness: isStone ? editorForm.thickness : '',
          size: isStone ? editorForm.size : '',
          rate: rateNum,
          description: editorForm.description.trim(),
          imageUrl: editorForm.imageUrl || `https://placehold.co/400x300?text=${encodeURIComponent(name)}`,
          unit: editorForm.unit,
        });
        if (!res.success) throw new Error(res.error || 'Failed to submit proposal.');
        toast({
          title: 'ریکویسٹ ایڈمن کو بھیج دی گئی! ✅',
          description: `"${name}" ایڈمن کی منظوری کے لیے سبمٹ ہو گیا ہے۔`,
        });
        setEditingProduct(null);
        await loadData();
        setActiveTab('proposals');
        return;
      }

      const rate = editingProduct.rate!;
      const photoChanged = Boolean(editorForm.imageUrl) && editorForm.imageUrl !== rate.imageUrl && !editorForm.imageUrl!.includes('placehold.co');
      const unitChanged = (editorForm.unit || 'Square feet') !== (rate.unit || 'Square feet');
      if (photoChanged || unitChanged) {
        const updatedRates = (supplier.rates || []).map(r =>
          r.id === rate.id
            ? { ...r, imageUrl: photoChanged ? editorForm.imageUrl! : r.imageUrl, unit: editorForm.unit }
            : r,
        );
        const saved = await saveSupplier({ ...supplier, rates: updatedRates });
        if (!saved.success) throw new Error(saved.error || 'Could not save photo.');
      }
      if (rateNum !== rate.rate) {
        const req = await submitSupplierRateRequest({
          supplierId: supplier.id,
          supplierName: supplier.name,
          materialId: rate.materialId,
          materialName: rate.materialName,
          materialType: rate.materialType || 'marble',
          currentRate: rate.rate,
          proposedRate: rateNum,
        });
        if (!req.success) throw new Error(req.error || 'Could not submit rate request.');
      }
      toast({
        title: 'محفوظ ہو گیا! ✅',
        description: rateNum !== rate.rate
          ? 'نیا ریٹ ایڈمن کی منظوری کے لیے بھیج دیا گیا ہے۔'
          : 'پروڈکٹ کی تفصیل محفوظ ہو گئی ہے۔',
      });
      setEditingProduct(null);
      await loadData();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'محفوظ نہیں ہو سکا',
        description: err.message || 'براہ کرم دوبارہ کوشش کریں۔',
      });
    } finally {
      setSavingEditor(false);
    }
  };

  // Resolve stock photo for a rate item in the Simple Catalog Cards view (mirrors Admin Manage Stock)
  const resolveSimpleCardPhoto = (rateObj: SupplierRate): { url: string | null; uploadedCount: number } => {
    const parsed = parseStoneNameAndSize(rateObj);
    const baseLower = parsed.baseName.trim().toLowerCase();
    const rawLower = (rateObj.materialName || '').trim().toLowerCase();

    const matchedUploads = listRatePhotos.filter(p => {
      const pName = (p.baseName || '').trim().toLowerCase();
      return pName === baseLower || pName === rawLower || (p.materialId && p.materialId === rateObj.materialId);
    });
    if (matchedUploads.length > 0) {
      return { url: matchedUploads[0].imageUrl, uploadedCount: matchedUploads.length };
    }
    if (rateObj.imageUrl && !rateObj.imageUrl.includes('placehold.co')) {
      return { url: rateObj.imageUrl, uploadedCount: 1 };
    }
    const byId = catalogProducts.find(c => c.id === rateObj.materialId && c.imageUrl && !c.imageUrl.includes('placehold.co'));
    if (byId?.imageUrl) {
      return { url: byId.imageUrl, uploadedCount: 0 };
    }
    const byName = catalogProducts.find(c => {
      const cName = (c.name || '').trim().toLowerCase();
      return c.imageUrl && !c.imageUrl.includes('placehold.co') && (cName === baseLower || cName === rawLower || (baseLower.length >= 4 && cName.includes(baseLower)));
    });
    return { url: byName?.imageUrl || null, uploadedCount: 0 };
  };

  // Direct camera upload for any card in Simple Catalog view
  const handleSimpleCardPhotoUpload = async (rateObj: SupplierRate, files: FileList | null) => {
    if (!supplier || !files || files.length === 0) return;
    setUploadingListRateId(rateObj.id);
    try {
      const parsed = parseStoneNameAndSize(rateObj);
      const thicknessVal = extractThicknessFromRate(rateObj, parsed.sizeSlot);
      let uploaded = 0;
      for (const file of Array.from(files)) {
        const compressed = await processImageFile(file);
        const res = await addSupplierRatePhoto({
          supplierId: supplier.id,
          supplierName: supplier.name,
          baseName: parsed.baseName,
          sizeSlot: parsed.sizeSlot,
          thickness: thicknessVal,
          materialId: rateObj.materialId,
          imageUrl: compressed,
          uploadedBy: 'supplier'
        });
        if (res.success) uploaded++;
      }
      if (uploaded > 0) {
        const refreshed = await getSupplierRatePhotos(supplier.id).catch(() => listRatePhotos);
        setListRatePhotos(refreshed);
        toast({
          title: `${uploaded} تصویر محفوظ ہو گئی! 📷`,
          description: `"${rateObj.materialName}" کی تصویر پورٹل اور ایڈمن پینل میں اپلوڈ ہو گئی ہے۔`
        });
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تصویر اپلوڈ نہیں ہو سکی",
        description: err.message || "براہ کرم دوبارہ کوشش کریں۔"
      });
    } finally {
      setUploadingListRateId(null);
    }
  };

  const filteredRates = (supplier?.rates || []).filter(rateObj => {
    if (categoryFilter === 'All') return true;
    
    const typeLower = rateObj.materialType?.toLowerCase() || '';
    const filterLower = categoryFilter.toLowerCase();
    
    // Smart mapping for Ceramic Styles
    if (filterLower.includes('ceramic') || filterLower.includes('tile')) {
      if (typeLower.includes('ceramic') || typeLower.includes('tile')) return true;
    }

    // Smart mapping for Over-Expert Team
    if (filterLower.includes('expert') || filterLower.includes('team') || filterLower.includes('fixing')) {
      if (typeLower.includes('expert') || typeLower.includes('team') || typeLower.includes('fixing') || typeLower.includes('service') || typeLower.includes('labor')) return true;
    }

    if (filterLower === 'marble' && typeLower === 'marble') return true;
    if (typeLower === filterLower) return true;
    if (typeLower.includes(filterLower) || filterLower.includes(typeLower)) return true;
    
    return false;
  });

  // Toggle Pause/Active on a rate
  const handleTogglePauseRate = async (rateObj: SupplierRate) => {
    if (!supplier) return;
    const currentStatus = rateObj.status || 'active';
    const nextStatus: 'active' | 'paused' = currentStatus === 'active' ? 'paused' : 'active';
    
    // Optimistic UI state update
    const updatedRates = (supplier.rates || []).map(r => {
      if (r.id === rateObj.id) {
        return {
          ...r,
          status: nextStatus,
          lastUpdated: new Date().toISOString()
        };
      }
      return r;
    });

    try {
      const result = await saveSupplier({
        ...supplier,
        rates: updatedRates
      });
      if (result.success) {
        setSupplier(prev => prev ? { ...prev, rates: updatedRates } : null);
        toast({
          title: nextStatus === 'paused' ? "Material Paused / Cancelled" : "Material Re-activated",
          description: `Successfully ${nextStatus === 'paused' ? 'paused/cancelled' : 'resumed'} billing contract rate for "${rateObj.materialName}".`,
        });
      } else {
        throw new Error(result.error);
      }
    } catch (err: any) {
      console.error("Failed to toggle pause status:", err);
      toast({
        title: "Action Failed",
        description: err.message || "Could not update material status.",
        variant: "destructive"
      });
    }
  };

  // Delete rate link entirely from supplier profile
  const handleDeleteRate = async (rateObj: SupplierRate) => {
    if (!supplier) return;
    const confirmDelete = window.confirm(`Are you sure you want to permanently delete and cancel the product "${rateObj.materialName}" from your directory? You will no longer supply this item.`);
    if (!confirmDelete) return;

    const updatedRates = (supplier.rates || []).filter(r => r.id !== rateObj.id);

    try {
      const result = await saveSupplier({
        ...supplier,
        rates: updatedRates
      });
      if (result.success) {
        setSupplier(prev => prev ? { ...prev, rates: updatedRates } : null);
        toast({
          title: "Product Directory Link Deleted",
          description: `Permanently removed "${rateObj.materialName}" from your active product list.`,
        });
      } else {
        throw new Error(result.error);
      }
    } catch (err: any) {
      console.error("Failed to delete rate:", err);
      toast({
        title: "Delete Failed",
        description: err.message || "Could not delete product from directory.",
        variant: "destructive"
      });
    }
  };

  const handleLogin = async () => {
    if (!auth) return;
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error("Popup login failed, trying redirect...", error);
      try {
        await signInWithRedirect(auth, provider);
      } catch (err: any) {
        console.error("Redirect login failed too:", err);
        alert("Login failed: " + err.message);
      }
    }
  };

  const handleLogout = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Signout failed:", error);
    }
  };

  if (loading || userLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 text-indigo-500 animate-spin" />
        <span className="text-sm font-semibold tracking-wider text-slate-400 font-mono">Loading Secure Portal...</span>
      </div>
    );
  }

  if (!supplier) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-amber-500/30">
        {/* Header */}
        <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-600 to-amber-400 flex items-center justify-center shadow-md">
              <Building2 className="h-4 w-4 text-slate-950 font-bold" />
            </div>
            <div>
              <span className="font-extrabold text-sm sm:text-base tracking-tight text-white block leading-tight">
                STONE EXPERT
              </span>
              <span className="text-[10px] text-amber-400 font-semibold tracking-widest uppercase">
                Vendor & Supplier Portal
              </span>
            </div>
          </Link>
          <Link href="/">
            <Button variant="ghost" size="sm" className="text-xs text-slate-400 hover:text-white hover:bg-slate-800 gap-1.5">
              <span>Main Website</span>
              <ArrowLeft className="h-3 w-3" />
            </Button>
          </Link>
        </header>

        {/* Center Recovery Card */}
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
          <div className="w-full max-w-md">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl p-6 sm:p-8 backdrop-blur-md relative overflow-hidden text-center">
              <div className="inline-flex p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 mb-4 shadow-inner">
                <KeyRound className="h-8 w-8" />
              </div>

              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mb-2">
                وینڈر و سپلائر پورٹل لاگ ان
              </h1>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed mb-6">
                براہ کرم اپنا 4 ہندسوں کا پاسورڈ / PIN یا رجسٹرڈ فون نمبر درج کریں تاکہ آپ کا مخصوص پورٹل فوری کھل جائے۔
              </p>

              <form onSubmit={handleFallbackLookup} className="space-y-4">
                <div className="space-y-2 text-left">
                  <div className="relative">
                    <Input
                      type="text"
                      value={fallbackPinInput}
                      onChange={(e) => {
                        setFallbackPinInput(e.target.value);
                        setFallbackError(null);
                      }}
                      placeholder="Enter 4-Digit PIN or Phone (e.g. 7861)"
                      className="bg-slate-950 border-slate-700 text-center font-mono text-lg tracking-widest text-white h-12 rounded-xl focus:ring-2 focus:ring-amber-500"
                      autoFocus
                    />
                  </div>

                  {fallbackError && (
                    <motion.div
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{fallbackError}</span>
                    </motion.div>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={fallbackLoading || !fallbackPinInput.trim()}
                  className="w-full h-11 bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-slate-950 font-bold text-sm rounded-xl gap-2 shadow-lg cursor-pointer"
                >
                  {fallbackLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>پورٹل کی تصدیق ہو رہی ہے...</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-4 w-4" />
                      <span>پورٹل کھولیں (Open Portal)</span>
                    </>
                  )}
                </Button>
              </form>

              <div className="pt-6 mt-6 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-2 text-xs">
                <Button 
                  type="button"
                  variant="ghost" 
                  size="sm"
                  onClick={() => loadData()}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  دوبارہ لوڈ کریں (Reload)
                </Button>
                <span className="text-slate-600">•</span>
                <Link href="/supplier">
                  <Button type="button" variant="ghost" size="sm" className="text-xs text-amber-400 hover:text-amber-300">
                    یونیورسل پورٹل (Universal Link)
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-900 py-3 text-center text-xs text-slate-600">
          Stone Expert © {new Date().getFullYear()} • Secure Vendor Access
        </footer>
      </div>
    );
  }

  // 0. PASSWORD GATE: Require password before showing supplier details & prices
  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-amber-500/30">
        
        {/* Top Header */}
        <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-600 to-amber-400 flex items-center justify-center shadow-md">
              <Building2 className="h-4 w-4 text-slate-950 font-bold" />
            </div>
            <div>
              <span className="font-extrabold text-sm sm:text-base tracking-tight text-white block leading-tight">
                STONE EXPERT
              </span>
              <span className="text-[10px] text-amber-400 font-semibold tracking-widest uppercase">
                Vendor Security Lock
              </span>
            </div>
          </Link>

          <Link href="/supplier">
            <Button variant="ghost" size="sm" className="text-xs text-amber-400 hover:text-amber-300 hover:bg-slate-800 gap-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              <span>تمام سپلائرز لاگ ان</span>
            </Button>
          </Link>
        </header>

        {/* Center Lock Box */}
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
          <div className="w-full max-w-md">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl p-6 sm:p-8 backdrop-blur-md relative overflow-hidden">
              
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
              
              <div className="text-center space-y-2 mb-6">
                <div className="inline-flex p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 mb-1 shadow-inner">
                  <Lock className="h-8 w-8" />
                </div>

                <div className="flex items-center justify-center gap-1.5">
                  <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5">
                    محفوظ وینڈر پورٹل
                  </Badge>
                </div>

                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  اسٹون ایکسپرٹ سپلائر پورٹل
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  اپنا مخصوص پاسورڈ یا پن درج کریں تاکہ آپ کا ذاتی سپلائر پورٹل کھل جائے۔
                </p>
              </div>

              {passError && (
                <div className="mb-5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{passError}</span>
                </div>
              )}

              <form onSubmit={handleUnlock} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                    <span>سپلائر پاسورڈ یا پن (Enter Password)</span>
                    <span className="text-[11px] text-slate-400 font-normal">اپنا مخصوص پاسورڈ درج کریں</span>
                  </label>

                  <div className="relative">
                    <Input
                      type={showPass ? "text" : "password"}
                      placeholder="اپنا پاسورڈ درج کریں..."
                      value={passInput}
                      onChange={(e) => {
                        setPassInput(e.target.value);
                        if (passError) setPassError(null);
                      }}
                      autoFocus
                      disabled={unlocking}
                      className="h-11 bg-slate-950/80 border-slate-700 text-white placeholder:text-slate-500 pr-10 text-sm tracking-wider font-mono rounded-xl focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={unlocking || !passInput.trim()}
                  className="w-full h-11 bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 hover:from-amber-500 hover:to-amber-700 text-slate-950 font-black text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {unlocking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-slate-950" />
                      <span>تصدیق ہو رہی ہے...</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-4 w-4 text-slate-950" />
                      <span>پورٹل ان لاک کریں (Unlock Portal)</span>
                    </>
                  )}
                </Button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-800/80 text-center space-y-2">
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Stone Expert محفوظ ایکسیس کنٹرول</span>
                </div>
                <div className="pt-1">
                  <Link href="/supplier" className="text-xs text-amber-400 hover:underline">
                    کیا آپ کوئی دوسرا سپلائر ہیں؟ عام وینڈر لاگ ان پر جائیں
                  </Link>
                </div>
              </div>

            </div>
          </div>
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-900 bg-slate-950 px-4 py-3 text-center text-xs text-slate-400">
          Stone Expert Management System • All Rights Reserved
        </footer>
      </div>
    );
  }

  // Full-screen product editor (Sir's spec 2026-12-07): the Edit button
  // opens a whole NEW screen to enter the product's full details.
  const renderEditorScreen = () => {
    if (!editingProduct) return null;
    const isNew = editingProduct.mode === 'new';
    const rate = editingProduct.rate;
    const parsed = rate ? parseStoneNameAndSize(rate) : null;
    return (
      <main className="max-w-3xl mx-auto px-4 py-8">
        <button
          type="button"
          onClick={() => setEditingProduct(null)}
          className="text-xs font-bold text-slate-300 hover:text-white flex items-center gap-1.5 mb-4 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>واپس پروڈکٹ لسٹ پر جائیں</span>
        </button>

        <form
          onSubmit={handleSaveEditor}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5"
        >
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Package className="h-5 w-5 text-amber-400" />
              <span>{isNew ? 'نیا پروڈکٹ ایڈ کریں' : 'پروڈکٹ ایڈٹ کریں'}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isNew
                ? 'پوری تفصیل ڈالیں — ایڈمن کی منظوری کے بعد یہ ایپ میں شامل ہو جائے گا۔'
                : 'ریٹ یا تصویر بدلیں — ریٹ کی تبدیلی ایڈمن کی منظوری کے لیے جائے گی، تصویر فوراً محفوظ ہو جائے گی۔'}
            </p>
          </div>

          {isRestrictedAccess && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center gap-3 text-xs">
              <Lock className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="text-slate-300">
                آپ صرف ان کیٹگریز میں مٹیریل ایڈ کر سکتے ہیں:{' '}
                <strong className="text-white">{allowedCategoriesList.join(', ')}</strong>
              </span>
            </div>
          )}

          {/* Photo */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-200 block">پروڈکٹ کی تصویر (Product Photo)</label>
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60">
              {editorForm.imageUrl ? (
                <div className="relative h-24 w-32 rounded-xl overflow-hidden border border-amber-500/40 shrink-0">
                  <img src={editorForm.imageUrl} alt="Product" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setEditorForm(prev => ({ ...prev, imageUrl: null, imageFileName: '' }))}
                    className="absolute top-1 right-1 bg-black/75 text-white rounded-full p-1 hover:bg-rose-600 transition-colors"
                    title="Remove photo"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="h-24 w-32 rounded-xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center text-slate-500 shrink-0">
                  <Camera className="h-6 w-6 mb-1 text-amber-400/80" />
                  <span className="text-[10px]">No Photo</span>
                </div>
              )}
              <div className="flex-1 text-center sm:text-left space-y-2">
                <p className="text-xs text-slate-300 font-semibold">اپنے ماربل / مٹیریل کی واضح تصویر اپلوڈ کریں</p>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer transition-colors">
                  {uploadingEditorPhoto ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>اپلوڈ ہو رہی ہے...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5" />
                      <span>{editorForm.imageUrl ? 'تصویر تبدیل کریں' : 'تصویر منتخب کریں'}</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleEditorPhotoUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-200 block">پتھر / پروڈکٹ کا نام *</label>
            {isNew ? (
              <>
                <datalist id="editor-stone-suggestions">
                  {catalogProductNames.map(name => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <Input
                  list="editor-stone-suggestions"
                  required
                  value={editorForm.productName}
                  onChange={(e) => setEditorForm(prev => ({ ...prev, productName: e.target.value }))}
                  placeholder="مثلاً: Ziarat White"
                  className="h-10 bg-slate-950 border-slate-700 text-white text-sm"
                />
              </>
            ) : (
              <p className="h-10 px-3 flex items-center rounded-md bg-slate-950 border border-slate-800 text-sm font-bold text-white">
                {editorForm.productName}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">کیٹگری (Category) *</label>
              {isNew ? (
                <select
                  value={editorForm.materialType}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditorForm(prev => ({ ...prev, materialType: val, unit: getDefaultUnitForCategory(val) }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-xs h-10 rounded-md px-3 text-white font-bold"
                >
                  {allowedCategoryOptions.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.labelEn} ({cat.labelUr})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="h-10 px-3 flex items-center rounded-md bg-slate-950 border border-slate-800 text-sm font-bold text-white">
                  {editorForm.materialType}
                </p>
              )}
            </div>

            {/* Unit */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">قیمت کی اکائی (Unit)</label>
              <select
                value={editorForm.unit}
                onChange={(e) => setEditorForm(prev => ({ ...prev, unit: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 text-xs h-10 rounded-md px-3 text-white font-bold"
              >
                <option value="Square feet">Square feet (sq. ft.)</option>
                <option value="Square meters">Square meters (sq. m.)</option>
                <option value="Liters">Liters (chemicals)</option>
                <option value="Kilograms">Kilograms (kg)</option>
                <option value="Units">Units (standard item counts)</option>
                <option value="Pieces">Pieces (pcs)</option>
              </select>
            </div>

            {/* Size */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">سائز (Size)</label>
              {isNew ? (
                <select
                  value={editorForm.size}
                  onChange={(e) => {
                    const nextSize = e.target.value;
                    const isTile = nextSize.includes('12"×12"') || nextSize.includes('12"×24"');
                    setEditorForm(prev => ({
                      ...prev,
                      size: nextSize,
                      thickness: isTile ? '4-Sutar' : prev.thickness,
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 text-xs h-10 rounded-md px-3 text-white font-bold"
                >
                  <option value='12"×12" Tile'>12&quot;×12&quot; Tile (4-Sutar)</option>
                  <option value='12"×24" Tile'>12&quot;×24&quot; Tile (4-Sutar)</option>
                  <option value='24"'>24&quot; Tiles / Slabs</option>
                  <option value='36"'>36&quot; Slabs</option>
                  <option value='48"'>48&quot; Slabs</option>
                  <option value='52"'>52&quot; Slabs</option>
                  <option value="Gangsaws">Gangsaw Size (Large Slabs)</option>
                  <option value="Counters">Counters / Strip Formats</option>
                  <option value="Slab">Custom Blocks / Slabs</option>
                </select>
              ) : (
                <p className="h-10 px-3 flex items-center rounded-md bg-slate-950 border border-slate-800 text-sm font-bold text-white">
                  {parsed?.sizeSlot || editorForm.size}
                </p>
              )}
            </div>

            {/* Thickness */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">تھکنس (Thickness)</label>
              {isNew ? (
                <select
                  value={editorForm.thickness}
                  onChange={(e) => setEditorForm(prev => ({ ...prev, thickness: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 text-xs h-10 rounded-md px-3 text-white font-bold"
                >
                  {THICKNESS_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              ) : (
                <p className="h-10 px-3 flex items-center rounded-md bg-slate-950 border border-slate-800 text-sm font-bold text-white">
                  {editorForm.thickness}
                </p>
              )}
            </div>

            {/* Rate */}
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-bold text-slate-200 block">اپنا ریٹ — فیکٹری ریٹ (روپے) *</label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-slate-400 font-bold">PKR</span>
                <Input
                  required
                  type="number"
                  placeholder="اپنا ریٹ درج کریں"
                  value={editorForm.rate}
                  onChange={(e) => setEditorForm(prev => ({ ...prev, rate: e.target.value }))}
                  className="bg-slate-950 border-slate-700 text-sm h-10 text-white pl-12 font-bold"
                />
              </div>
              {!isNew && rate && Number(editorForm.rate) !== rate.rate && (
                <p className="text-[11px] text-amber-300">
                  پرانا ریٹ: Rs {rate.rate.toLocaleString()} — نیا ریٹ ایڈمن کی منظوری کے لیے جائے گا۔
                </p>
              )}
            </div>

            {/* Origin + description (new only) */}
            {isNew && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-200 block">Origin</label>
                  <select
                    value={editorForm.origin}
                    onChange={(e) => setEditorForm(prev => ({ ...prev, origin: e.target.value as 'Local' | 'Imported' }))}
                    className="w-full bg-slate-950 border border-slate-700 text-xs h-10 rounded-md px-3 text-white font-bold"
                  >
                    <option value="Local">Local (Pakistan)</option>
                    <option value="Imported">Imported</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-200 block">تفصیل / نوٹ</label>
                  <Textarea
                    placeholder="اس پتھر کی خصوصیات لکھیں..."
                    value={editorForm.description}
                    onChange={(e) => setEditorForm(prev => ({ ...prev, description: e.target.value }))}
                    className="bg-slate-950 border-slate-700 text-sm min-h-[70px] text-white"
                  />
                </div>
              </>
            )}
          </div>

          {/* Existing product: pause / delete */}
          {!isNew && rate && (
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-800">
              <span className={`text-[11px] font-black px-2 py-1 rounded ${
                rate.status === 'paused'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}>
                {rate.status === 'paused' ? 'Paused' : 'Active'}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  await handleTogglePauseRate(rate);
                  setEditingProduct(prev =>
                    prev && prev.rate
                      ? { ...prev, rate: { ...prev.rate, status: rate.status === 'paused' ? 'active' : 'paused' } }
                      : prev,
                  );
                }}
                className="h-8 text-[11px] font-bold border-slate-700 text-amber-400 hover:bg-amber-950/20 gap-1 cursor-pointer"
              >
                {rate.status === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{rate.status === 'paused' ? 'Resume کریں' : 'Pause کریں'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => {
                  handleDeleteRate(rate);
                  setEditingProduct(null);
                }}
                className="h-8 text-[11px] font-bold gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>پروڈکٹ ہٹائیں</span>
              </Button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditingProduct(null)}
              className="text-xs text-slate-400 hover:text-white w-full sm:w-auto"
            >
              منسوخ کریں
            </Button>
            <Button
              type="submit"
              disabled={savingEditor || uploadingEditorPhoto}
              className="w-full sm:w-auto h-11 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm rounded-xl gap-2 cursor-pointer"
            >
              {savingEditor ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>محفوظ ہو رہا ہے...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>{isNew ? 'ایڈمن کو سبمٹ کریں' : 'محفوظ کریں'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </main>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      
      {/* 1. PORTAL HEADER */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {supplier.factoryImageUrl ? (
              <img
                src={supplier.factoryImageUrl}
                alt={supplier.name}
                className="h-11 w-11 rounded-xl object-cover border border-amber-500/40 shrink-0"
              />
            ) : (
              <div className="bg-indigo-600/20 p-2.5 rounded-xl border border-indigo-500/30">
                <Building2 className="h-6 w-6 text-indigo-400" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 bg-indigo-500/20 text-indigo-400 rounded-full border border-indigo-500/30">
                  Stone Expert Supplier Portal
                </span>
              </div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                {supplier.name || 'My Factory Portal'}
              </h1>
            </div>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-center">
            {supplier.allowCuttingOptimizer !== false && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setShowFactoryOnboarding(false);
                  setActiveTab(activeTab === 'cutting-optimizer' ? 'products' : 'cutting-optimizer');
                }}
                className={`text-xs font-black gap-1.5 cursor-pointer ${
                  activeTab === 'cutting-optimizer'
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>
                  {activeTab === 'cutting-optimizer'
                    ? 'واپس پروڈکٹس پر جائیں'
                    : 'کٹنگ آپٹیمائزر (Cutting Optimizer)'}
                </span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowFactoryOnboarding(true)}
              className="text-xs border-slate-700 hover:bg-slate-800 text-slate-200 gap-1.5"
            >
              <Edit className="h-3.5 w-3.5 text-indigo-400" />
              <span>فیکٹری ڈیٹیل (Factory Profile)</span>
            </Button>
            <Button 
              variant="outline" 
              size="sm"
              onClick={handleLockPortal}
              className="text-xs border-amber-600/40 hover:bg-amber-950/30 text-amber-300 gap-1.5"
            >
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              <span>پورٹل لاک کریں (Lock)</span>
            </Button>
            <Link href="/" target="_blank">
              <Button variant="ghost" className="text-xs text-slate-400 hover:text-white hover:bg-slate-800">
                Stone Expert Store
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* FIRST-TIME ONBOARDING STEP 1: FACTORY DETAILS & PHOTO */}
      {showFactoryOnboarding ? (
        <main className="max-w-2xl mx-auto px-4 py-8">
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 flex items-center gap-2.5">
              <div className="h-7 w-7 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0">
                1
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-white truncate">فیکٹری کی تفصیلات</p>
                <p className="text-[10px] text-amber-300 truncate">Factory Name, Photo, Phone & Address</p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 flex items-center gap-2.5 opacity-70">
              <div className="h-7 w-7 rounded-full bg-slate-800 text-slate-300 font-black text-xs flex items-center justify-center shrink-0">
                2
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-200 truncate">میرے پروڈکٹس</p>
                <p className="text-[10px] text-slate-400 truncate">My Products</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveFactoryProfile} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Building2 className="h-5 w-5 text-amber-400" />
                <span>اپنی فیکٹری / شوروم کی تفصیلات درج کریں</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                پہلی بار پورٹل کھولنے پر اپنی فیکٹری کا نام، تصویر، فون نمبر اور مکمل پتہ محفوظ کریں، اس کے بعد اگلے قدم پر اپنے مٹیریل اور ریٹ اپلوڈ کریں۔
              </p>
            </div>

            {/* Factory Photo Upload */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-200 block">
                فیکٹری کی تصویر لگائیں (Factory Photo)
              </label>
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60">
                {onboardingForm.factoryImageUrl ? (
                  <div className="relative h-24 w-32 rounded-xl overflow-hidden border border-amber-500/40 shrink-0">
                    <img
                      src={onboardingForm.factoryImageUrl}
                      alt="Factory"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setOnboardingForm(prev => ({ ...prev, factoryImageUrl: '' }))}
                      className="absolute top-1 right-1 bg-black/75 text-white rounded-full p-1 hover:bg-rose-600 transition-colors"
                      title="Remove photo"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <div className="h-24 w-32 rounded-xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center text-slate-500 shrink-0">
                    <Camera className="h-6 w-6 mb-1 text-amber-400/80" />
                    <span className="text-[10px]">No Photo</span>
                  </div>
                )}

                <div className="flex-1 text-center sm:text-left space-y-2">
                  <p className="text-xs text-slate-300 font-semibold">
                    اپنی فیکٹری، گودام یا سائن بورڈ کی واضح تصویر اپلوڈ کریں
                  </p>
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer transition-colors">
                    {uploadingFactoryPhoto ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>اپلوڈ ہو رہی ہے...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5" />
                        <span>{onboardingForm.factoryImageUrl ? 'تصویر تبدیل کریں' : 'فیکٹری کی تصویر منتخب کریں'}</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploadingFactoryPhoto(true);
                        try {
                          const compressed = await processImageFile(file);
                          setOnboardingForm(prev => ({ ...prev, factoryImageUrl: compressed }));
                        } finally {
                          setUploadingFactoryPhoto(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Factory Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">
                فیکٹری کا نام (Factory / Company Name) *
              </label>
              <Input
                required
                value={onboardingForm.name}
                onChange={(e) => setOnboardingForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="مثلاً: پاک ماربل اینڈ گرینائٹ فیکٹری"
                className="h-10 bg-slate-950 border-slate-700 text-white text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-200 block">
                  فون / واٹس ایپ نمبر (Phone Number) *
                </label>
                <Input
                  required
                  value={onboardingForm.phone}
                  onChange={(e) => setOnboardingForm(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="0300-1234567"
                  className="h-10 bg-slate-950 border-slate-700 text-white text-sm font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-200 block">
                  رابطہ شخص کا نام (Contact Person)
                </label>
                <Input
                  value={onboardingForm.contactPerson}
                  onChange={(e) => setOnboardingForm(prev => ({ ...prev, contactPerson: e.target.value }))}
                  placeholder="مالک یا مینیجر کا نام"
                  className="h-10 bg-slate-950 border-slate-700 text-white text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-200 block">
                فیکٹری کا مکمل پتہ (Factory Address) *
              </label>
              <Textarea
                required
                rows={2}
                value={onboardingForm.address}
                onChange={(e) => setOnboardingForm(prev => ({ ...prev, address: e.target.value }))}
                placeholder="پلاٹ نمبر، روڈ، انڈسٹریل ایریا، شہر..."
                className="bg-slate-950 border-slate-700 text-white text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800">
              {supplier.profileCompleted && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowFactoryOnboarding(false)}
                  className="text-xs text-slate-400 hover:text-white w-full sm:w-auto"
                >
                  واپس پورٹل پر جائیں
                </Button>
              )}
              <Button
                type="submit"
                disabled={savingFactoryProfile || uploadingFactoryPhoto}
                className="w-full sm:w-auto sm:ml-auto h-11 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm rounded-xl gap-2 cursor-pointer"
              >
                {savingFactoryProfile ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>محفوظ ہو رہا ہے...</span>
                  </>
                ) : (
                  <>
                    <span>محفوظ کریں اور پروڈکٹس پر جائیں (Next: My Products)</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </form>
        </main>
      ) : activeTab === 'cutting-optimizer' && supplier.allowCuttingOptimizer !== false ? (
        /* FULL-WIDTH EXCLUSIVE CUTTING OPTIMIZER WORKSTATION FOR AUTHORIZED SUPPLIERS & SPECIAL PARTNERS */
        <main className="max-w-[1600px] mx-auto px-3 sm:px-5 py-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/90 border border-emerald-500/30 rounded-2xl px-4 py-3 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
                <Scissors className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-black text-white">
                    سادہ کٹنگ آپٹیمائزر (Simple Cutting Optimizer)
                  </h2>
                  <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                    Exclusive Partner Tool
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-400">
                  {supplier.name} کے لیے سادہ سلیب کٹنگ — اپنی سلیب، اپنے پیس، بل اور پی ڈی ایف
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveTab('products')}
              className="border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>واپس پروڈکٹس پر جائیں</span>
            </Button>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
            <SupplierCuttingOptimizer
              supplier={supplier}
              onBack={() => setActiveTab('products')}
            />
          </div>
        </main>
      ) : editingProduct ? (
        renderEditorScreen()
      ) : (
      /* 2. BODY CONTAINER */
      <main className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT COLUMN: VENDOR INFO */}
        <div className="lg:col-span-4 space-y-6">
          
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-full blur-2xl -mr-6 -mt-6" />
            
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                <FileText className="h-4 w-4" /> Factory Profile
              </h2>
              <button
                type="button"
                onClick={() => setShowFactoryOnboarding(true)}
                className="text-[11px] font-bold text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Edit className="h-3 w-3" /> Edit
              </button>
            </div>

            {supplier.factoryImageUrl && (
              <div className="mb-4 rounded-xl overflow-hidden border border-slate-800 h-36 w-full bg-slate-950">
                <img
                  src={supplier.factoryImageUrl}
                  alt={supplier.name}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            
            <div className="space-y-4 text-xs">
              <div>
                <span className="text-slate-400 block mb-1">Contact Representative</span>
                <span className="font-semibold text-white text-sm block">{supplier.contactPerson || 'Not provided'}</span>
              </div>
              
              <div className="pt-3 border-t border-slate-800/60 flex items-center gap-2.5">
                <div className="bg-slate-800 p-2 rounded-lg">
                  <Phone className="h-4 w-4 text-slate-400" />
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">Phone Number</span>
                  <a href={`tel:${supplier.phone}`} className="font-semibold text-white hover:text-indigo-400 transition-colors">
                    {supplier.phone || 'Not provided'}
                  </a>
                </div>
              </div>

              {supplier.email && (
                <div className="pt-3 border-t border-slate-800/60 flex items-center gap-2.5">
                  <div className="bg-slate-800 p-2 rounded-lg">
                    <Mail className="h-4 w-4 text-slate-400" />
                  </div>
                  <div>
                    <span className="text-slate-400 block mb-0.5">Email Address</span>
                    <a href={`mailto:${supplier.email}`} className="font-semibold text-white hover:text-indigo-400 transition-colors">
                      {supplier.email}
                    </a>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-800/60 flex items-center gap-2.5">
                <div className="bg-slate-800 p-2 rounded-lg">
                  <MapPin className="h-4 w-4 text-slate-400" />
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">Factory/Office Address</span>
                  <span className="font-semibold text-white">{supplier.address || 'Not provided'}</span>
                </div>
              </div>
              
              {/* AUTHORIZED CATEGORIES SCOPE */}
              <div className="pt-3 border-t border-slate-800/60">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-slate-400 font-medium flex items-center gap-1.5">
                    {isRestrictedAccess ? (
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    Authorized Scope / الاؤ کیٹگریز
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {isRestrictedAccess ? 'Restricted' : 'Full Catalog'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {allowedCategoriesList.map(cat => (
                    <Badge key={cat} className="bg-indigo-950/70 text-indigo-300 border border-indigo-500/30 text-[10px] px-2 py-0.5 font-medium">
                      {cat}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                <span className="text-slate-400">Status</span>
                <Badge className={supplier.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border-rose-500/20'}>
                  {supplier.status === 'active' ? 'Active Partner' : 'Suspended'}
                </Badge>
              </div>
            </div>
          </div>

          {/* DYNAMIC METRIC CARD */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 text-xs text-slate-400 space-y-3.5">
            <h3 className="font-semibold text-white text-xs flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              How this works:
            </h3>
            <p className="leading-relaxed">
              <strong>1. Adjust active rates</strong> in your directory to instantly let the Stone Expert showroom team know of rate decreases or increases.
            </p>
            <p className="leading-relaxed">
              <strong>2. Suggest a New Stone/Item</strong> when a new shipping cargo has arrived at your factory, including its size, sutar, and wholesale rate.
            </p>
            <p className="leading-relaxed text-indigo-400 font-medium">
              We update showroom quote rates based on your active listings immediately. Thank you for your partnership!
            </p>
          </div>

        </div>

        {/* RIGHT COLUMN: INTERACTIVE TABS */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* TAB BAR — Sir's spec: products list first, then history, then optimizer */}
          <div className="flex flex-wrap border-b border-slate-850">
            <button
              onClick={() => setActiveTab('products')}
              className={`flex-1 min-w-[140px] py-3 px-2 text-center text-xs font-bold border-b-2 tracking-wider uppercase transition-all cursor-pointer ${
                activeTab === 'products'
                  ? 'border-indigo-500 text-white bg-indigo-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/40'
              }`}
            >
              📦 میرے پروڈکٹس ({supplier.rates?.length || 0})
            </button>
            <button
              onClick={() => setActiveTab('proposals')}
              className={`flex-1 min-w-[130px] py-3 px-2 text-center text-xs font-bold border-b-2 tracking-wider uppercase transition-all cursor-pointer ${
                activeTab === 'proposals'
                  ? 'border-indigo-500 text-white bg-indigo-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/40'
              }`}
            >
              📬 Submission History ({proposals.length})
            </button>
            {supplier.allowCuttingOptimizer !== false && (
              <button
                onClick={() => setActiveTab('cutting-optimizer')}
                className="flex-1 min-w-[155px] py-3 px-2 text-center text-xs font-extrabold border-b-2 border-emerald-500/70 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 tracking-wider uppercase transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Scissors className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>کٹنگ آپٹیمائزر</span>
              </button>
            )}
          </div>

          <AnimatePresence mode="wait">
            
            {/* TAB 1: ACTIVE DIRECTORY RATES + FAST ADD MATERIAL/RATE/PHOTO */}
            {/* TAB 1: MY PRODUCTS — like the admin Product page (Sir's spec 2026-12-07) */}
            {activeTab === 'products' && (
              <motion.div
                key="products-tab"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                {/* Header: title + count + add button + view toggle + category filter */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-extrabold text-white text-sm flex items-center gap-2">
                        <Package className="h-4 w-4 text-amber-400 shrink-0" />
                        <span>میرے پروڈکٹس (My Products) — {supplier.rates?.length || 0}</span>
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        پہلے اپنے پروڈکٹس دیکھیں — ایڈٹ بٹن سے پوری نئی اسکرین کھلے گی، وہاں پوری تفصیل ڈالیں۔
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={() => openEditor(null)}
                      className="h-10 px-5 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5 rounded-xl cursor-pointer shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                      <span>＋ نیا پروڈکٹ ایڈ کریں</span>
                    </Button>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 font-bold px-2 uppercase tracking-wider">دکھائیں:</span>
                      <button
                        type="button"
                        onClick={() => setProductViewMode('table')}
                        className={`px-3 py-1 rounded-md text-xs font-extrabold transition-all cursor-pointer ${
                          productViewMode === 'table'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        ٹیبل
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductViewMode('cards')}
                        className={`px-3 py-1 rounded-md text-xs font-extrabold transition-all cursor-pointer ${
                          productViewMode === 'cards'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        کارڈ
                      </button>
                    </div>
                    <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 font-bold px-2 uppercase tracking-wider">Category:</span>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="bg-slate-900 border-0 text-xs h-7 rounded px-2.5 text-white focus:ring-1 focus:ring-indigo-500 font-bold"
                      >
                        {!isRestrictedAccess && <option value="All">All Categories</option>}
                        {allowedCategoryOptions.map(cat => (
                          <option key={cat.id} value={cat.id}>{cat.labelEn}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {filteredRates.length === 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
                    <Package className="h-8 w-8 text-slate-600 mx-auto" />
                    <p className="text-xs text-slate-400 italic">ابھی کوئی پروڈکٹ نہیں ہے — نیا پروڈکٹ ایڈ کریں۔</p>
                    <Button
                      type="button"
                      onClick={() => openEditor(null)}
                      className="h-10 px-5 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>＋ نیا پروڈکٹ ایڈ کریں</span>
                    </Button>
                  </div>
                ) : (
                  <>
                    {/* TABLE view (desktop) — like the admin Product page */}
                    {productViewMode === 'table' && (
                      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl hidden md:block">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                              <th className="text-right px-3 py-2.5 font-bold">تصویر</th>
                              <th className="text-right px-3 py-2.5 font-bold">پروڈکٹ</th>
                              <th className="text-right px-3 py-2.5 font-bold">قسم</th>
                              <th className="text-center px-3 py-2.5 font-bold">سائز / تھکنس</th>
                              <th className="text-right px-3 py-2.5 font-bold">ریٹ</th>
                              <th className="text-center px-3 py-2.5 font-bold">حالت</th>
                              <th className="px-3 py-2.5" />
                            </tr>
                          </thead>
                          <tbody>
                            {filteredRates.map((rateObj) => {
                              const pendingReq = rateRequests.find(req => req.materialId === rateObj.materialId && req.status === 'pending');
                              const parsed = parseStoneNameAndSize(rateObj);
                              const thicknessVal = extractThicknessFromRate(rateObj, parsed.sizeSlot);
                              const photoInfo = resolveSimpleCardPhoto(rateObj);
                              const isPaused = rateObj.status === 'paused';
                              return (
                                <tr key={rateObj.id} className="border-b border-slate-800/60 hover:bg-slate-900/60">
                                  <td className="px-3 py-2">
                                    {photoInfo.url ? (
                                      <img
                                        src={photoInfo.url}
                                        alt={rateObj.materialName}
                                        className="h-11 w-14 rounded-lg object-cover border border-slate-800"
                                      />
                                    ) : (
                                      <div className="h-11 w-14 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500">
                                        <Camera className="h-4 w-4 text-amber-400/70" />
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span className={`font-bold text-white block ${isPaused ? 'line-through text-slate-400' : ''}`}>
                                      {rateObj.materialName}
                                    </span>
                                    {pendingReq && (
                                      <span className="text-[10px] font-bold text-amber-400">
                                        Pending: Rs {pendingReq.proposedRate.toLocaleString()}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-slate-300">{rateObj.materialType}</td>
                                  <td className="px-3 py-2 text-center text-slate-300">
                                    {parsed.sizeSlot} • {thicknessVal}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-extrabold text-emerald-400">
                                    Rs {Number(rateObj.rate || 0).toLocaleString()}
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded ${
                                      isPaused
                                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    }`}>
                                      {isPaused ? 'Paused' : 'Active'}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-left">
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => openEditor(rateObj)}
                                      className="h-8 px-3 text-[11px] font-black bg-indigo-600 hover:bg-indigo-500 text-white gap-1 cursor-pointer"
                                    >
                                      <Edit className="h-3.5 w-3.5" />
                                      <span>ایڈٹ کریں</span>
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* CARD view — phones always, desktop when cards view is chosen */}
                    <div className={productViewMode === 'cards'
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 md:hidden'}
                    >
                      {filteredRates.map((rateObj) => {
                        const pendingReq = rateRequests.find(req => req.materialId === rateObj.materialId && req.status === 'pending');
                        const parsed = parseStoneNameAndSize(rateObj);
                        const thicknessVal = extractThicknessFromRate(rateObj, parsed.sizeSlot);
                        const photoInfo = resolveSimpleCardPhoto(rateObj);
                        const isUploadingPhoto = uploadingListRateId === rateObj.id;
                        const isPaused = rateObj.status === 'paused';
                        return (
                          <div
                            key={rateObj.id}
                            className={`rounded-xl border overflow-hidden flex flex-col bg-slate-950/90 transition-all ${
                              isPaused
                                ? 'border-rose-500/40 opacity-80'
                                : 'border-slate-800 hover:border-amber-500/40 shadow-md'
                            }`}
                          >
                            <div className="relative h-32 w-full bg-slate-900 overflow-hidden group">
                              {photoInfo.url ? (
                                <img
                                  src={photoInfo.url}
                                  alt={rateObj.materialName}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-500">
                                  <Camera className="h-6 w-6 text-amber-400/70" />
                                  <span className="text-[10px] font-bold">تصویر اپلوڈ کریں</span>
                                </div>
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
                              <div className="absolute top-2 left-2 flex items-center gap-1">
                                <span className="px-2 py-0.5 rounded-md bg-slate-950/85 border border-emerald-500/40 text-[11px] font-mono font-extrabold text-emerald-400 backdrop-blur-sm">
                                  Rs {Number(rateObj.rate || 0).toLocaleString()}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-slate-950/85 border border-amber-500/40 text-[10px] font-bold text-amber-300 backdrop-blur-sm">
                                  {thicknessVal}
                                </span>
                              </div>
                              <label
                                title="اسٹاک کی تصویر اپلوڈ کریں (Upload Stock Photos)"
                                className="absolute top-2 right-2 h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1 cursor-pointer shadow-lg transition-colors"
                              >
                                {isUploadingPhoto ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Camera className="h-3.5 w-3.5" />
                                )}
                                <span>{photoInfo.uploadedCount > 0 ? `${photoInfo.uploadedCount}` : 'تصویر'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  className="hidden"
                                  disabled={isUploadingPhoto}
                                  onChange={(e) => {
                                    handleSimpleCardPhotoUpload(rateObj, e.target.files);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2">
                                <span className={`text-xs font-extrabold leading-tight line-clamp-1 ${isPaused ? 'text-slate-400 line-through' : 'text-white'}`}>
                                  {rateObj.materialName}
                                </span>
                                <span className={`shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded ${
                                  isPaused
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                }`}>
                                  {isPaused ? 'Paused' : 'Active'}
                                </span>
                              </div>
                            </div>
                            <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] text-slate-300 bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded font-bold">
                                  {rateObj.materialType}
                                </span>
                                {rateObj.unit && (
                                  <span className="text-[10px] text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded font-bold">
                                    /{rateObj.unit}
                                  </span>
                                )}
                                {pendingReq && (
                                  <Badge variant="outline" className="text-[9px] bg-amber-500/10 text-amber-400 border-amber-500/20 font-bold uppercase py-0 px-1.5 h-4.5 rounded">
                                    Pending: Rs {pendingReq.proposedRate.toLocaleString()}
                                  </Badge>
                                )}
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openEditor(rateObj)}
                                className="w-full h-9 text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white gap-1.5 cursor-pointer"
                              >
                                <Edit className="h-4 w-4" />
                                <span>ایڈٹ کریں — پوری تفصیل</span>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {/* TAB 3: PROPOSALS LOG / HISTORY */}
            {activeTab === 'proposals' && (
              <motion.div
                key="proposals-tab"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                  <div className="p-4 border-b border-slate-800 bg-slate-900/40">
                    <h3 className="font-semibold text-white text-sm">Product Proposal History</h3>
                    <p className="text-xs text-slate-400">Track and review the status of materials offered to Stone Expert.</p>
                  </div>

                  <div className="divide-y divide-slate-850">
                    {proposals.length === 0 ? (
                      <div className="p-10 text-center text-slate-500 italic text-xs">
                        You have not submitted any product offers yet.
                      </div>
                    ) : (
                      proposals.map((prop) => (
                        <div key={prop.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-900/40 transition-colors">
                          <div className="flex items-start gap-3.5">
                            <img 
                              src={prop.imageUrl || "https://placehold.co/150?text=Stone"} 
                              alt={prop.productName} 
                              className="h-12 w-12 rounded-lg object-cover border border-slate-800"
                            />
                            <div>
                              <span className="text-xs font-bold text-white block">{prop.productName}</span>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-[10px] text-slate-400">
                                <span className="bg-slate-800 px-1.5 py-0.5 rounded uppercase font-semibold">
                                  {prop.materialType}
                                </span>
                                <span>Size: {prop.size}</span>
                                <span>Thickness: {prop.thickness}</span>
                                <span>Submitted: {new Date(prop.createdAt).toLocaleDateString()}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between md:justify-end gap-6 border-t md:border-t-0 border-slate-850 pt-2 md:pt-0">
                            <div>
                              <span className="text-[10px] text-slate-400 block md:text-right">Offer Price</span>
                              <span className="text-xs font-bold text-indigo-400">PKR {prop.rate.toLocaleString()} /{prop.unit || 'sqft'}</span>
                            </div>

                            <div className="w-28 text-right">
                              {prop.status === 'pending' && (
                                <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20 gap-1 text-[10px] py-1">
                                  <Clock className="h-3 w-3 text-amber-400" /> Pending Review
                                </Badge>
                              )}
                              {prop.status === 'approved' && (
                                <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/20 gap-1 text-[10px] py-1">
                                  <CheckCircle className="h-3 w-3 text-emerald-400" /> Approved
                                </Badge>
                              )}
                              {prop.status === 'rejected' && (
                                <Badge className="bg-rose-500/15 text-rose-400 border-rose-500/20 gap-1 text-[10px] py-1">
                                  <XCircle className="h-3 w-3 text-rose-400" /> Dismissed
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

      </main>
      )}

      {/* FOOTER */}
      <footer className="border-t border-slate-900 bg-slate-950 py-8 px-4 text-center text-xs text-slate-500 flex flex-col items-center justify-center gap-3">
        <Link href="/" className="flex items-center gap-2">
          <div className="h-8 w-8 relative flex items-center justify-center rounded-full overflow-hidden bg-slate-950 border border-slate-800 shrink-0">
            <Icons.logo alt="Stone Expert Logo" className="object-contain h-full w-full p-0.5" />
          </div>
          <span className="font-headline text-lg font-extrabold tracking-wider" style={{ color: '#dfb96c' }}>Stone Expert</span>
        </Link>
        <p>© {new Date().getFullYear()} Stone Expert Twin Cities. All rights reserved.</p>
        <p className="mt-0.5">Authorized Vendor Portal. Securely encrypted and processed.</p>
      </footer>

    </div>
  );
}
