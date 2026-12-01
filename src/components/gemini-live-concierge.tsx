'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  X,
  Minimize2,
  Maximize2,
  Send,
  Sparkles,
  Scale,
  Compass,
  Calculator,
  Layers,
  AlertCircle,
  Loader2,
  MessageSquare,
  ArrowRight,
  CheckCircle2,
  Wrench,
  UserCheck,
  Phone,
  LayoutGrid,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/language-context';
import { useCalculation } from '@/context/calculation-context';
import {
  getMarbles,
  getFixingMaterials,
  getServiceProviders,
  getRepresentatives,
  getPartnerCompanies,
  getBuildYourHomeRatesConfig,
  getRenovationRatesConfig,
  defaultRepresentatives,
  defaultPartnerCompanies,
} from '@/lib/admin-actions';
import {
  getClientInstantMarbles,
  getClientInstantFixingMaterials,
  getClientInstantServiceProviders,
  getBundledBusinessConfig,
  getBundledCostsConfig,
} from '@/lib/instant-catalog';
import { getPortalGuide, type PortalGuidePayload } from '@/lib/live-guide-data';
import { cn } from '@/lib/utils';
import { GoogleGenAI, Modality, type LiveServerMessage, type Session as LiveSession } from '@google/genai';
import {
  buildLiveSystemInstruction,
  LIVE_FUNCTION_DECLARATIONS,
  searchCatalog,
  getAppOverview,
  compareCatalogMaterials,
  resolveRoute,
  type FullAppSnapshot,
  type CatalogMarble,
  type CatalogFixing,
  type CatalogServiceProvider,
  type CatalogRepresentative,
  type CatalogPartnerCompany,
} from '@/lib/live-concierge-logic';

type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
}

interface ComparisonCardItem {
  id: string;
  name: string;
  materialType: string;
  origin: string;
  ratePerSqFt: number;
  variantLabel: string;
  estimatedTotalPKR: number;
  uses: string;
}

interface ComparisonCardData {
  areaSqFt: number;
  items: ComparisonCardItem[];
}

interface ProductPreviewItem {
  id: string;
  name: string;
  materialType: string;
  origin: string;
  imageUrl: string;
  priceRangePKR: string;
}

interface AppInfoChemicalItem {
  id: string;
  name: string;
  category: string;
  pricePKR: number;
  unit?: string;
}

interface AppInfoProviderItem {
  id: string;
  name: string;
  service: string;
  phone: string;
  jobs?: Array<{ title: string; pricePKR?: number; price?: number; unit: string }>;
}

interface AppInfoRepItem {
  id: string;
  nameEn: string;
  nameUr?: string;
  phone: string;
  regionEn: string;
}

interface ActiveAppInfoState {
  chemicals: AppInfoChemicalItem[];
  serviceProviders: AppInfoProviderItem[];
  representatives: AppInfoRepItem[];
}

function downsampleFloat32To16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : input[start] || 0;
  }
  return result;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToPcm24kFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

const HIDDEN_PREFIXES = ['/dashboard', '/admin', '/representative', '/supplier'];

// Scroll a navigation target into view and highlight it briefly (same amber
// ring the calculator voice guide uses), retrying while the page is still
// rendering. Needed because home-page category rows use
// content-visibility:auto: their position shifts as sections render in, so a
// single scrollIntoView fired 260ms after navigation lands on estimated
// layout and the customer is left looking at the header instead of the row.
// Only scrolls when the target is actually out of view, and stops once its
// position is stable, so it never fights the user's own scrolling.
function scrollNavTargetIntoView(targetId: string) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const deadline = Date.now() + 4000;
  let highlighted = false;
  let lastTop: number | null = null;
  let stableTicks = 0;
  const tick = () => {
    const el = document.getElementById(targetId) as HTMLElement | null;
    if (!el) {
      if (Date.now() < deadline) window.setTimeout(tick, 300);
      return;
    }
    const rect = el.getBoundingClientRect();
    const inView = rect.top >= 0 && rect.top < window.innerHeight * 0.8;
    if (!inView) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      lastTop = null;
      stableTicks = 0;
    } else {
      if (lastTop !== null && Math.abs(rect.top - lastTop) < 4) {
        stableTicks += 1;
      } else {
        stableTicks = 0;
      }
      lastTop = rect.top;
      if (stableTicks >= 1 && !highlighted) {
        highlighted = true;
        el.classList.add('ring-2', 'ring-amber-500', 'ring-offset-2');
        window.setTimeout(() => {
          el.classList.remove('ring-2', 'ring-amber-500', 'ring-offset-2');
        }, 2200);
        return;
      }
    }
    if (Date.now() < deadline) window.setTimeout(tick, 300);
  };
  tick();
}

export function GeminiLiveConcierge() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const { requirements } = useCalculation();

  const isInternalPortal = HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  const [status, setStatus] = useState<ConnectionStatus>('idle');
  // Which connect step is in progress, shown in the welcome card while
  // connecting so a stuck connect can be pinpointed live (mic prompt, token
  // fetch, or the Live session itself).
  const [connectPhase, setConnectPhase] = useState<'mic' | 'token' | 'connect' | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [activeGuide, setActiveGuide] = useState<PortalGuidePayload | null>(null);
  const [activeComparison, setActiveComparison] = useState<ComparisonCardData | null>(null);
  const [activeProducts, setActiveProducts] = useState<ProductPreviewItem[]>([]);
  const [activeAppInfo, setActiveAppInfo] = useState<ActiveAppInfoState | null>(null);
  const [lastNavLabel, setLastNavLabel] = useState<string | null>(null);

  // Direct Gemini Live session (browser -> Google). The old /api/live-ws relay
  // only existed inside the custom server.ts, which Firebase App Hosting never
  // runs — that is why the assistant could never connect in production.
  const liveSessionRef = useRef<LiveSession | null>(null);
  const snapshotRef = useRef<FullAppSnapshot | null>(null);
  const welcomeSentRef = useRef<boolean>(false);
  const tokenAbortRef = useRef<AbortController | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const isConnectedRef = useRef<boolean>(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const autoConnectAttemptedRef = useRef<boolean>(false);
  // Guards for the connect watchdog (see startLiveSession): each attempt gets
  // a generation id, and a 20s timer fails only the attempt it was started
  // for. A late success from a superseded or timed-out attempt is closed
  // instead of flipping the widget to 'connected'.
  const connectGenRef = useRef(0);
  const connectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectTimedOutRef = useRef(false);

  const pathnameRef = useRef(pathname);
  const languageRef = useRef(language);
  const reqCountRef = useRef(requirements.length);
  const requirementsRef = useRef(requirements);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    reqCountRef.current = requirements.length;
    requirementsRef.current = requirements;
  }, [requirements]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const dismissed = sessionStorage.getItem('stone_expert_welcome_dismissed') === 'true';
      if (dismissed) setIsWelcomeDismissed(true);
    }
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts, activeGuide, activeComparison, activeProducts, activeAppInfo]);

  // Keep the live snapshot's route & quotation context fresh whenever the user
  // navigates — the model reads it when inspect_current_context is called.
  useEffect(() => {
    const snap = snapshotRef.current;
    if (snap) {
      const qItems = requirements.map((r) => ({
        name: r.name,
        type: r.type,
        total: Number(r.total) || 0,
      }));
      snap.quotationItems = qItems;
      snap.quotationTotalPKR = qItems.reduce((sum, item) => sum + item.total, 0);
    }
  }, [pathname, requirements]);

  const stopAudioPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsModelSpeaking(false);
  }, []);

  const cleanupSession = useCallback(() => {
    isConnectedRef.current = false;
    stopAudioPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (tokenAbortRef.current) {
      tokenAbortRef.current.abort();
      tokenAbortRef.current = null;
    }

    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }

    if (liveSessionRef.current) {
      try {
        liveSessionRef.current.close();
      } catch {
        // ignore
      }
      liveSessionRef.current = null;
    }
    snapshotRef.current = null;
    welcomeSentRef.current = false;

    setStatus('idle');
    setConnectPhase(null);
    setIsModelSpeaking(false);
  }, [stopAudioPlayback]);

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, [cleanupSession]);

  const appendTranscript = useCallback((role: 'user' | 'assistant' | 'system', chunk: string) => {
    const text = chunk;
    if (!text) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && role !== 'system') {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${text}`,
        };
        return updated;
      }
      return [
        ...prev.slice(-24),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          text: text.trimStart(),
        },
      ];
    });
  }, []);

  const playPcm24kChunk = useCallback((base64Audio: string) => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx) return;

    if (outCtx.state === 'suspended') {
      outCtx.resume().catch(() => {});
    }

    const float32 = base64ToPcm24kFloat32(base64Audio);
    if (float32.length === 0) return;

    const audioBuffer = outCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = outCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now + 0.01, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setIsModelSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsModelSpeaking(false);
      }
    };

    source.start(startAt);
  }, []);

  // Execute one Gemini Live function call against the live snapshot and apply
  // its UI effects directly. This is the code that used to run inside server.ts
  // (which never runs in production); the logic itself is unchanged.
  const executeToolCall = useCallback(
    (call: { id?: string; name?: string; args?: Record<string, any> }) => {
      const args = (call.args || {}) as Record<string, any>;
      const snapshot = snapshotRef.current;
      let toolResult: Record<string, any> = { ok: true };

      if (!snapshot) {
        return { id: call.id, name: call.name, response: { ok: false, error: 'No catalog snapshot loaded yet.' } };
      }

      if (call.name === 'navigate_to_page') {
        const displayMode = args.displayMode === 'scroll_to_row' ? 'scroll_to_row' : 'full_view';
        const openLightbox = Boolean(args.openLightbox);
        const resolved = resolveRoute(
          String(args.route || 'home'),
          snapshot,
          args.marbleId ? String(args.marbleId) : undefined,
          args.searchQuery ? String(args.searchQuery) : undefined,
          displayMode,
          openLightbox,
          args.area ? String(args.area) : undefined
        );
        setLastNavLabel(languageRef.current === 'ur' ? resolved.labelUr : resolved.labelEn);
        if (resolved.guideTopic) {
          setActiveGuide(getPortalGuide(resolved.guideTopic));
        }
        const targetUrl = String(resolved.url);

        let scrollTarget = resolved.scrollTarget ? String(resolved.scrollTarget) : undefined;
        if (!scrollTarget && typeof window !== 'undefined') {
          try {
            const parsed = new URL(targetUrl, window.location.origin);
            if (parsed.hash && parsed.hash.length > 1) {
              scrollTarget = parsed.hash.slice(1);
            } else if (resolved.focusCategory) {
              scrollTarget = `category-${String(resolved.focusCategory)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')}`;
            }
          } catch {
            // keep scrollTarget undefined; the page itself still scrolls where it can
          }
        }

        let isSamePath = false;
        try {
          isSamePath = new URL(targetUrl, window.location.origin).pathname === pathnameRef.current;
        } catch {
          // ignore
        }
        if (isSamePath) {
          router.push(targetUrl, { scroll: false });
        } else {
          router.push(targetUrl);
        }

        if (scrollTarget) {
          scrollNavTargetIntoView(scrollTarget);
        }

        if (openLightbox || resolved.shouldMinimizeDrawer !== false) {
          setIsDrawerOpen(false);
        }

        toolResult = {
          navigated: true,
          url: resolved.url,
          pageUrdu: resolved.labelUr,
          pageEnglish: resolved.labelEn,
        };
      } else if (call.name === 'search_catalog') {
        const res = searchCatalog(
          snapshot,
          args.query ? String(args.query) : undefined,
          args.category ? String(args.category) : undefined
        );
        if (res.marbles.length > 0) {
          setActiveProducts(
            res.marbles.slice(0, 6).map((m) => ({
              id: m.id,
              name: m.name,
              materialType: m.materialType,
              origin: m.origin,
              imageUrl: m.imageUrl,
              priceRangePKR: m.priceRangePKR,
            }))
          );
          res.marbles.slice(0, 6).forEach((m) => {
            try {
              router.prefetch(`/product-detail/${encodeURIComponent(m.id)}`);
            } catch {
              // prefetch is best-effort only
            }
          });
        }
        if (res.serviceProviders.length > 0 || res.representatives.length > 0 || res.fixingMaterialsAndChemicals.length > 0) {
          setActiveAppInfo({
            chemicals: res.fixingMaterialsAndChemicals.slice(0, 6),
            serviceProviders: res.serviceProviders.slice(0, 4),
            representatives: res.representatives.slice(0, 4),
          });
        }
        toolResult = res;
      } else if (call.name === 'get_app_overview') {
        const overview = getAppOverview(snapshot, args.scope ? String(args.scope) : 'all');
        if (overview.serviceProviders || overview.representatives || overview.fixingMaterialsAndTools) {
          setActiveAppInfo({
            chemicals: (overview.fixingMaterialsAndTools || []).slice(0, 6),
            serviceProviders: (overview.serviceProviders || []).slice(0, 4),
            representatives: (overview.representatives || []).slice(0, 4),
          });
        }
        toolResult = overview;
      } else if (call.name === 'inspect_current_context') {
        toolResult = {
          currentPath: pathnameRef.current,
          currentLanguage: languageRef.current,
          quotationCount: reqCountRef.current,
          quotationTotalPKR: snapshot.quotationTotalPKR,
          quotationItems: snapshot.quotationItems,
          activeProduct: snapshot.activeProduct || null,
        };
      } else if (call.name === 'compare_materials') {
        const names = Array.isArray(args.materialNames) ? args.materialNames.map(String) : [];
        const area =
          typeof args.areaSqFt === 'number' && args.areaSqFt > 0 ? args.areaSqFt : undefined;
        const comparison = compareCatalogMaterials(snapshot, names, area);
        setActiveComparison(comparison);
        if (args.openComparePage) {
          const firstId = comparison.items[0]?.id || 'ziarat-white';
          setLastNavLabel(
            languageRef.current === 'ur' ? 'تمام مواد اور قیمتوں کا موازنہ' : 'Material Cost Comparison'
          );
          setActiveGuide(getPortalGuide('compare'));
          router.push(`/order/${firstId}/compare`);
        }
        toolResult = comparison;
      } else if (call.name === 'explain_calculator_or_comparison') {
        const topic = String(args.topic || 'catalog');
        setActiveGuide(getPortalGuide(topic));
        toolResult = { displayedGuideForTopic: topic, ok: true };
      } else if (call.name === 'switch_app_language') {
        const lang = String(args.language || 'ur') === 'en' ? 'en' : 'ur';
        setLanguage(lang);
        toolResult = { switchedTo: lang };
      }

      return { id: call.id, name: call.name, response: toolResult };
    },
    [router, setLanguage]
  );

  // Send the warm shopkeeper Welcome Note (same wording the relay server used
  // to trigger). Deferred in background auto-start until the customer taps —
  // before any user gesture the output AudioContext stays suspended, so the
  // greeting would otherwise play to nobody.
  const sendWelcomePrompt = useCallback((initialTopic?: string) => {
    const session = liveSessionRef.current;
    if (!session || welcomeSentRef.current) return;
    welcomeSentRef.current = true;

    const topic = typeof initialTopic === 'string' ? initialTopic.trim() : '';
    const welcomePrompt = topic
      ? `Customer opened Stone Expert portal (path: "${pathnameRef.current}", language: ${languageRef.current}, saved quote items: ${reqCountRef.current}) and clicked quick topic: "${topic}". Deliver a brief warm Urdu welcome and immediately answer/open the relevant section using tools.`
      : `New client entered Stone Expert portal (path: "${pathnameRef.current}", language: ${languageRef.current}, saved quote items: ${reqCountRef.current}). Deliver a warm Pakistani showroom owner Welcome Note in Urdu, briefly mention Marble, Granite, Tiles, Corian, Chemicals & Tools, Expert Fixers/Polishers, Site Visit Representatives, Build Your Home, Calculators & Price Comparison, and ask how you can help today.`;

    try {
      session.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: welcomePrompt }] }],
        turnComplete: true,
      });
    } catch {
      // session closed mid-send; the next tap retries via startLiveSession
      welcomeSentRef.current = false;
    }
  }, []);

  // Stream the microphone to the Live session at 16kHz PCM.
  const startMicStreaming = useCallback((micStream: MediaStream) => {
    const InputAudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const inCtx = new InputAudioCtx({ sampleRate: 16000 });
    inputAudioCtxRef.current = inCtx;

    const source = inCtx.createMediaStreamSource(micStream);
    const processor = inCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;

    source.connect(processor);
    processor.connect(inCtx.destination);

    processor.onaudioprocess = (e) => {
      if (!isConnectedRef.current || isMutedRef.current) return;
      const session = liveSessionRef.current;
      if (!session) return;

      const rawChannel = e.inputBuffer.getChannelData(0);
      const downsampled = downsampleFloat32To16k(rawChannel, inCtx.sampleRate);
      const base64 = float32ToPcm16Base64(downsampled);
      try {
        session.sendRealtimeInput({
          audio: { data: base64, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch {
        // session closed; cleanup handles the rest
      }
    };
  }, []);

  const startLiveSession = useCallback(
    async (initialTopic?: string, opts?: { background?: boolean }) => {
      const background = opts?.background === true;

      // Already live: a tap is a user gesture, so resume audio output, open the
      // drawer, and send the deferred Welcome Note (or the quick topic).
      if (status === 'connecting' || status === 'connected') {
        if (outputAudioCtxRef.current?.state === 'suspended') {
          outputAudioCtxRef.current.resume().catch(() => {});
        }
        setIsDrawerOpen(true);
        if (status === 'connected' && liveSessionRef.current) {
          if (!welcomeSentRef.current) {
            sendWelcomePrompt(initialTopic);
          } else if (initialTopic) {
            try {
              liveSessionRef.current.sendClientContent({
                turns: [{ role: 'user', parts: [{ text: initialTopic }] }],
                turnComplete: true,
              });
            } catch {
              // session closed mid-send; the next tap retries
            }
          }
        }
        return;
      }

      setErrorMessage(null);
      setStatus('connecting');

      // Watchdog: if this attempt is still stuck in 'connecting' after 20s
      // (slow token mint, a mic-permission prompt, or a Live connect that
      // never settles), surface a visible error with a retry instead of
      // leaving the widget invisible forever.
      const gen = ++connectGenRef.current;
      connectTimedOutRef.current = false;
      if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = setTimeout(() => {
        if (connectGenRef.current !== gen || isConnectedRef.current) return;
        connectTimedOutRef.current = true;
        tokenAbortRef.current?.abort();
        setErrorMessage(
          languageRef.current === 'ur'
            ? 'لائیو وائس کنکشن میں دیر ہو رہی ہے۔ براہ کرم دوبارہ کوشش کریں۔'
            : 'Live Voice is taking too long to connect. Please try again.'
        );
        setStatus('error');
      }, 20000);

      if (!background) {
        setIsDrawerOpen(true);
        setIsWelcomeDismissed(true);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('stone_expert_welcome_dismissed', 'true');
        }
      }

      try {
        // Create 24kHz playback context. In background auto-start there is no
        // user gesture yet, so it starts suspended; the first tap resumes it.
        const OutputAudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const outCtx = new OutputAudioCtx({ sampleRate: 24000 });
        if (outCtx.state === 'suspended') {
          await outCtx.resume().catch(() => {});
        }
        outputAudioCtxRef.current = outCtx;
        nextStartTimeRef.current = 0;

      setConnectPhase('mic');
        // Capture microphone at 16kHz (or downsample if hardware forces 44.1/48kHz).
        // Do NOT await the mic prompt unbounded: on first visit the browser
        // shows a permission prompt, and while it sits unanswered getUserMedia
        // never settles — the token fetch and the Live connect behind it stall
        // too, until the 20s watchdog fires. Race it with an 8s timeout and
        // continue without the mic (typing still works; retry re-asks).
        let micStream: MediaStream | null = null;
        try {
          const micPromise = navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          // If the prompt is answered late, stop that stream — we already
          // proceeded without it.
          micPromise
            .then((late) => {
              if (late !== micStream) late.getTracks().forEach((track) => track.stop());
            })
            .catch(() => {});
          micStream = await Promise.race([
            micPromise,
            new Promise<MediaStream | null>((resolve) =>
              window.setTimeout(() => resolve(null), 8000)
            ),
          ]);
          if (!micStream) {
            setMicAvailable(false);
            setIsMuted(true);
            isMutedRef.current = true;
          } else {
            mediaStreamRef.current = micStream;
            setMicAvailable(true);
            if (typeof window !== 'undefined') {
              localStorage.setItem('stone_expert_live_autostart', 'true');
            }
          }
        } catch {
          setMicAvailable(false);
          setIsMuted(true);
          isMutedRef.current = true;
        }

        // Instant full-app catalog snapshot so Live Voice connects immediately
        // without waiting on Firestore. These are the same JSON shapes the old
        // relay server consumed over the wire; the casts only bridge the app's
        // Marble/FixingMaterial types to the shared catalog types.
        const instantMarbles = getClientInstantMarbles();
        const instantFixings = getClientInstantFixingMaterials();
        const instantProviders = getClientInstantServiceProviders();
        const instantBusinessConfig = getBundledBusinessConfig();
        const instantCostsConfig = getBundledCostsConfig();

        const qItems = requirementsRef.current.map((r) => ({
          name: r.name,
          type: r.type,
          total: Number(r.total) || 0,
        }));
        const qTotal = qItems.reduce((sum, item) => sum + item.total, 0);

        const snapshot: FullAppSnapshot = {
          marbles: instantMarbles as unknown as CatalogMarble[],
          fixingMaterials: instantFixings as unknown as CatalogFixing[],
          serviceProviders: instantProviders as unknown as CatalogServiceProvider[],
          representatives: defaultRepresentatives as unknown as CatalogRepresentative[],
          partnerCompanies: defaultPartnerCompanies as unknown as CatalogPartnerCompany[],
          costsConfig: instantCostsConfig,
          businessConfig: instantBusinessConfig,
          quotationItems: qItems,
          quotationTotalPKR: qTotal,
          activeProduct: null,
        };
        snapshotRef.current = snapshot;

      setConnectPhase('token');
        // 1) Mint a short-lived ephemeral token (server-only; the API key never
        // leaves the server). Distinct error if the token service is unreachable.
        // IMPORTANT: send a JSON body. An empty POST is rejected by the hosting
        // frontend with HTTP 411 (verified live: empty POST -> 411, POST with
        // '{}' -> 200 with a token). Sending no body here used to stall the
        // connect until the 20s watchdog fired.
        const abort = new AbortController();
        tokenAbortRef.current = abort;
        let token: string;
        try {
          const tokenRes = await fetch('/api/live-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
            signal: abort.signal,
          });
          if (!tokenRes.ok) throw new Error('TOKEN_FETCH_FAILED');
          const data = (await tokenRes.json()) as { token?: unknown };
          if (typeof data.token !== 'string' || !data.token) throw new Error('TOKEN_FETCH_FAILED');
          token = data.token;
        } finally {
          tokenAbortRef.current = null;
        }

        // Superseded while minting the token (newer attempt, or the 20s
        // watchdog fired): stop here instead of connecting a stale session.
        if (gen !== connectGenRef.current || connectTimedOutRef.current) return;

      setConnectPhase('connect');
        // 2) Connect DIRECTLY to the Gemini Live API with the ephemeral token.
        // The SDK switches to the browser-friendly BidiGenerateContentConstrained
        // endpoint with ?access_token= when the key starts with "auth_tokens/".
        const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
        const systemInstruction = buildLiveSystemInstruction(snapshot);

        const session = await ai.live.connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Zephyr' },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
            tools: [{ functionDeclarations: LIVE_FUNCTION_DECLARATIONS }],
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;

              if (content?.inputTranscription?.text) {
                appendTranscript('user', content.inputTranscription.text);
              }
              if (content?.outputTranscription?.text) {
                appendTranscript('assistant', content.outputTranscription.text);
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  playPcm24kChunk(part.inlineData.data);
                }
              }

              if (content?.interrupted) stopAudioPlayback();

              if (message.toolCall?.functionCalls?.length) {
                const responses = message.toolCall.functionCalls.map((call) =>
                  executeToolCall(call)
                );
                try {
                  liveSessionRef.current?.sendToolResponse({ functionResponses: responses });
                } catch {
                  // session closed mid-response
                }
              }
            },
            onerror: () => {
              if (!isConnectedRef.current) {
                setErrorMessage(
                  languageRef.current === 'ur'
                    ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
                    : 'Could not connect to Live Voice server. Please try again.'
                );
                setStatus('error');
              }
            },
            onclose: () => {
              if (isConnectedRef.current) {
                cleanupSession();
              }
            },
          },
        });
        liveSessionRef.current = session;

        // A newer attempt (or the 20s watchdog) already superseded this one:
        // close the late session and stop this attempt's mic instead of
        // flipping the widget to 'connected' behind the newer attempt/error.
        if (gen !== connectGenRef.current || connectTimedOutRef.current) {
          try {
            session.close();
          } catch {
            // ignore
          }
          liveSessionRef.current = null;
          if (micStream) {
            micStream.getTracks().forEach((track) => track.stop());
            if (mediaStreamRef.current === micStream) mediaStreamRef.current = null;
          }
          try {
            outCtx.close().catch(() => {});
          } catch {
            // ignore
          }
          if (outputAudioCtxRef.current === outCtx) outputAudioCtxRef.current = null;
          return;
        }

        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }

        isConnectedRef.current = true;
        setStatus('connected');
        setConnectPhase(null);

        // Refresh latest live Firestore prices, providers, reps, partners &
        // build/renovation rates silently into the snapshot the tools read.
        Promise.all([
          getMarbles().catch(() => null),
          getFixingMaterials().catch(() => null),
          getServiceProviders().catch(() => null),
          getRepresentatives().catch(() => null),
          getPartnerCompanies().catch(() => null),
          getBuildYourHomeRatesConfig().catch(() => null),
          getRenovationRatesConfig().catch(() => null),
        ]).then(
          ([
            freshMarbles,
            freshFixings,
            freshProviders,
            freshReps,
            freshPartners,
            freshBuild,
            freshRenovation,
          ]) => {
            const snap = snapshotRef.current;
            if (!snap) return;
            if (Array.isArray(freshMarbles) && freshMarbles.length > 0) {
              snap.marbles = freshMarbles as unknown as CatalogMarble[];
            }
            if (Array.isArray(freshFixings) && freshFixings.length > 0) {
              snap.fixingMaterials = freshFixings as unknown as CatalogFixing[];
            }
            if (Array.isArray(freshProviders) && freshProviders.length > 0) {
              snap.serviceProviders = freshProviders as unknown as CatalogServiceProvider[];
            }
            if (Array.isArray(freshReps) && freshReps.length > 0) {
              snap.representatives = freshReps as unknown as CatalogRepresentative[];
            }
            if (Array.isArray(freshPartners) && freshPartners.length > 0) {
              snap.partnerCompanies = freshPartners as unknown as CatalogPartnerCompany[];
            }
            if (freshBuild) snap.buildYourHome = freshBuild;
            if (freshRenovation) snap.renovation = freshRenovation;
          }
        );

        // Start mic streaming once the Live session is ready
        if (micStream) {
          startMicStreaming(micStream);
        }

        // Foreground starts greet the customer at once. Background auto-start
        // stays silent until the first tap (see sendWelcomePrompt).
        if (!background) {
          sendWelcomePrompt(initialTopic);
        }
      } catch (err: any) {
        setConnectPhase(null);
        const isTokenFailure = err?.message === 'TOKEN_FETCH_FAILED';
        const isAbort = err?.name === 'AbortError';
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        if (isAbort) {
          // Aborted by the 20s watchdog: keep its visible error state (with
          // retry) instead of silently going idle.
          if (connectTimedOutRef.current) return;
          setStatus('idle');
          return;
        }
        setErrorMessage(
          isTokenFailure
            ? languageRef.current === 'ur'
              ? 'لائیو وائس سروس سے رابطہ نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
              : 'Could not reach the Live Voice service. Please try again.'
            : languageRef.current === 'ur'
              ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
              : 'Could not connect to Live Voice server. Please try again.'
        );
        setStatus('error');
      }
    },
    [
      appendTranscript,
      cleanupSession,
      executeToolCall,
      playPcm24kChunk,
      sendWelcomePrompt,
      startMicStreaming,
      status,
      stopAudioPlayback,
    ]
  );

  // Auto-connect on mount: the session is live as soon as the app opens.
  // Background mode connects silently (no drawer, no welcome yet) — the
  // welcome card stays as the single tap that resumes audio and greets.
  useEffect(() => {
    if (isInternalPortal || autoConnectAttemptedRef.current) return;
    if (typeof window === 'undefined') return;

    autoConnectAttemptedRef.current = true;
    startLiveSession(undefined, { background: true });
  }, [isInternalPortal, startLiveSession]);

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');

    if (status !== 'connected' || !liveSessionRef.current) {
      startLiveSession(trimmed);
      return;
    }

    appendTranscript('user', trimmed);
    try {
      liveSessionRef.current.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: trimmed }] }],
        turnComplete: true,
      });
    } catch {
      // session closed; the next send retries via startLiveSession
    }
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
  };

  const dismissWelcomeCard = () => {
    setIsWelcomeDismissed(true);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('stone_expert_welcome_dismissed', 'true');
    }
  };

  if (isInternalPortal) return null;

  const isUr = language === 'ur';

  return (
    <>
      {/* Welcome Note Prompt Card on first portal entry.
          It also stays visible while a background auto-start session is live
          but silent: that one tap resumes audio output and greets. It stays
          mounted while connecting too (with a spinner) — hiding it then left
          the page with no voice button at all whenever the connect was slow
          or stuck. It hides only once dismissed. */}
      <AnimatePresence>
        {!isDrawerOpen && !isWelcomeDismissed && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.25 }}
            className="fixed bottom-4 left-4 z-50 w-[92vw] max-w-[370px] rounded-2xl border border-amber-500/40 bg-slate-950/95 text-white shadow-2xl backdrop-blur-md p-4"
            dir={isUr ? 'rtl' : 'ltr'}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="relative h-10 w-10 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/25">
                  <Volume2 className="h-5 w-5" />
                  <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 border-2 border-slate-950 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-amber-400">
                      {isUr ? 'جیمنی لائیو دکاندار گائیڈ' : 'Gemini Live Concierge'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold leading-snug text-white">
                    {isUr
                      ? 'السلام علیکم! سٹون ایکسپرٹ میں خوش آمدید'
                      : 'Welcome to Stone Expert Portal!'}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissWelcomeCard}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Minimize welcome card"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* While connecting, stay visible with a spinner; on failure show
                the error + retry here instead of vanishing. */}
            {status === 'connecting' && (
              <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 text-[11px] font-semibold text-amber-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-amber-400" />
                <span>
                  {connectPhase === 'mic'
                    ? isUr
                      ? 'مائیک کی اجازت لی جا رہی ہے...'
                      : 'Waiting for microphone permission...'
                    : connectPhase === 'token'
                      ? isUr
                        ? 'وائس ٹوکن لیا جا رہا ہے...'
                        : 'Getting voice token...'
                      : isUr
                        ? 'لائیو وائس سے کنکشن قائم ہو رہا ہے...'
                        : 'Connecting to Live Voice...'}
                </span>
              </div>
            )}

            {status === 'error' && errorMessage && (
              <div className="mt-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-2 text-[11px] text-rose-200">
                <p>{errorMessage}</p>
                <button
                  type="button"
                  onClick={() => startLiveSession()}
                  className="mt-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                >
                  {isUr ? 'دوبارہ کوشش کریں' : 'Retry Connection'}
                </button>
              </div>
            )}

            <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
              {isUr
                ? 'آپ کو ماربل، گرینائٹ، کچن، سیڑھیوں کا ریٹ چاہیے یا قیمتوں کا موازنہ کرنا ہے؟ بات شروع کریں — میں آپ کو درست پیج پر لے جا کر پورا طریقہ سمجھاؤں گا۔'
                : 'Looking for Marble, Granite, Kitchen/Stair calculators, or price comparisons? Talk live to get instant navigation and step-by-step guidance.'}
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                { label: isUr ? 'ماربل و گرینائٹ' : 'Marble & Granite', topic: 'مجھے ماربل اور گرینائٹ دکھائیں اور ریٹ بتائیں' },
                { label: isUr ? 'کچن / سیڑھی حساب' : 'Calculators', topic: 'مجھے کچن اور سیڑھیوں کے کیلکولیٹر کا طریقہ بتائیں' },
                { label: isUr ? 'قیمتوں کا موازنہ' : 'Compare Rates', topic: 'مجھے ماربل اور گرینائٹ کا کمپیریزن کر کے دکھائیں' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => startLiveSession(chip.topic)}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white/10 hover:bg-amber-500/20 border border-white/15 hover:border-amber-400/50 text-amber-200 transition-colors cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              onClick={() => startLiveSession()}
              disabled={status === 'connecting'}
              className="mt-3 w-full h-10 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-xs gap-2 rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-70"
            >
              {status === 'connecting' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span>
                {status === 'connecting'
                  ? isUr
                    ? 'کنکشن قائم ہو رہا ہے...'
                    : 'Connecting...'
                  : isUr
                    ? 'لائیو وائس گفتگو شروع کریں'
                    : 'Start Live Voice Conversation'}
              </span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Trigger Pill when Welcome Card is dismissed or Drawer is minimized */}
      {!isDrawerOpen && isWelcomeDismissed && (
        <div className="fixed bottom-4 left-4 z-50">
          <Button
            type="button"
            onClick={() => {
              if (status === 'idle' || status === 'error') {
                startLiveSession();
              } else {
                setIsDrawerOpen(true);
                // Opening a live-but-silent background session is a user
                // gesture: greet now so the customer hears the Welcome Note.
                if (status === 'connected' && !welcomeSentRef.current) {
                  sendWelcomePrompt();
                }
              }
            }}
            className={cn(
              'h-11 px-4 rounded-full shadow-2xl border-2 gap-2 transition-all cursor-pointer',
              status === 'connected'
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-300 animate-pulse'
                : status === 'error'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-300 hover:scale-105'
                  : 'bg-slate-950 hover:bg-slate-900 text-amber-300 border-amber-500/60 hover:scale-105'
            )}
          >
            {status === 'connecting' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : status === 'connected' ? (
              <Volume2 className="h-4 w-4" />
            ) : status === 'error' ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
            <span className="text-xs font-extrabold">
              {status === 'error'
                ? isUr
                  ? 'دوبارہ کوشش کریں'
                  : 'Tap to retry'
                : status === 'connected'
                  ? isModelSpeaking
                    ? isUr
                      ? 'گائیڈ بول رہا ہے...'
                      : 'Guide Speaking...'
                    : isUr
                      ? 'لائیو وائس آن ہے'
                      : 'Live Voice Active'
                  : isUr
                    ? 'لائیو صوتی گائیڈ'
                    : 'Live Voice Guide'}
            </span>
          </Button>
        </div>
      )}

      {/* Expanded Live Voice Concierge Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-4 left-4 z-50 w-[93vw] sm:w-[410px] max-h-[82vh] flex flex-col rounded-2xl border border-amber-500/40 bg-slate-950/95 text-white shadow-2xl backdrop-blur-md overflow-hidden"
            dir={isUr ? 'rtl' : 'ltr'}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/40 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    'h-9 w-9 rounded-full flex items-center justify-center shrink-0',
                    status === 'connected'
                      ? isModelSpeaking
                        ? 'bg-amber-500 text-slate-950 animate-pulse'
                        : 'bg-emerald-500 text-slate-950'
                      : status === 'connecting'
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-rose-500/20 text-rose-400'
                  )}
                >
                  {status === 'connecting' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : status === 'connected' ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-amber-400 truncate">
                    {isUr ? 'سٹون ایکسپرٹ لائیو گائیڈ' : 'Stone Expert Live Voice'}
                  </div>
                  <div className="text-[11px] text-slate-300 truncate">
                    {status === 'connecting'
                      ? isUr
                        ? 'کنکشن قائم ہو رہا ہے...'
                        : 'Connecting to Gemini Live...'
                      : status === 'connected'
                        ? isModelSpeaking
                          ? isUr
                            ? 'جواب دے رہے ہیں...'
                            : 'Speaking...'
                          : isMuted || !micAvailable
                            ? isUr
                              ? 'مائیک میوٹ ہے (ٹائپ کریں)'
                              : 'Mic muted (type below)'
                            : isUr
                              ? 'آپ کی بات سنی جا رہی ہے...'
                              : 'Listening to you...'
                        : status === 'error'
                          ? isUr
                            ? 'کنکشن میں مسئلہ'
                            : 'Connection Error'
                          : isUr
                            ? 'بند ہے'
                            : 'Disconnected'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {status === 'connected' && micAvailable && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={toggleMute}
                    className={cn(
                      'h-8 w-8 rounded-full',
                      isMuted
                        ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    )}
                    title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                  >
                    {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                )}
                {status === 'connected' && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={cleanupSession}
                    className="h-8 w-8 rounded-full bg-rose-600/80 hover:bg-rose-600 text-white"
                    title={isUr ? 'گفتگو ختم کریں' : 'End Voice Call'}
                  >
                    <PhoneOff className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => setIsDrawerOpen(false)}
                  className="h-8 w-8 rounded-full text-slate-300 hover:text-white hover:bg-white/10"
                  title={isUr ? 'چھوٹا کریں' : 'Minimize'}
                >
                  <Minimize2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Active Page / Action Strip */}
            {lastNavLabel && (
              <div className="px-3.5 py-1.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-1.5 text-[11px] text-amber-200">
                <Compass className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">
                  {isUr ? `موجودہ صفحہ: ${lastNavLabel}` : `Opened: ${lastNavLabel}`}
                </span>
              </div>
            )}

            {/* Error Alert */}
            {errorMessage && (
              <div className="m-3 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <div className="space-y-2 flex-1">
                  <p>{errorMessage}</p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => startLiveSession()}
                    className="h-7 px-3 bg-amber-500 text-slate-950 font-bold text-[11px]"
                  >
                    {isUr ? 'دوبارہ کوشش کریں' : 'Retry Connection'}
                  </Button>
                </div>
              </div>
            )}

            {/* Visual Guide / Comparison Cards + Live Transcripts */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[340px] min-h-[180px]">
              {!micAvailable && status === 'connected' && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                  {isUr
                    ? 'مائیکروفون کی اجازت نہیں ملی — آپ آواز سن سکتے ہیں اور نیچے لکھ کر بات جاری رکھ سکتے ہیں۔'
                    : 'Microphone permission unavailable — you can still hear voice responses and type messages below.'}
                </div>
              )}

              {transcripts.length === 0 && status === 'connecting' && (
                <div className="py-8 text-center text-xs text-slate-400 space-y-2">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-amber-400" />
                  <p>
                    {isUr
                      ? 'سٹون ایکسپرٹ لائیو وائس شروع ہو رہی ہے...'
                      : 'Starting Stone Expert Live Voice...'}
                  </p>
                </div>
              )}

              {transcripts.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    'flex',
                    entry.role === 'user' ? 'justify-end' : 'justify-start'
                  )}
                >
                  <div
                    className={cn(
                      'max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap',
                      entry.role === 'user'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-900 border border-white/10 text-slate-100'
                    )}
                  >
                    {entry.text}
                  </div>
                </div>
              ))}

              {/* Interactive Stone Preview Cards with Photo + Direct Page/Lightbox Links */}
              {activeProducts.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-slate-900/95 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-400">
                      <Layers className="h-3.5 w-3.5" />
                      <span>
                        {isUr ? 'منتخب ماربل و گرینائٹ' : 'Matched Stones'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveProducts([])}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {activeProducts.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center gap-2.5 rounded-lg bg-slate-950/85 border border-white/10 p-2"
                      >
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-md object-cover shrink-0 border border-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{prod.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {prod.origin} • {prod.materialType} • {prod.priceRangePKR}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsDrawerOpen(false);
                                router.push(`/product-detail/${encodeURIComponent(prod.id)}`);
                              }}
                              className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                            >
                              {isUr ? 'مکمل صفحہ کھولیں' : 'View Page'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsDrawerOpen(false);
                                router.push(`/product-detail/${encodeURIComponent(prod.id)}?lightbox=1`);
                              }}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/10 text-amber-200 hover:bg-white/20 cursor-pointer"
                            >
                              {isUr ? 'بڑی تصویر' : 'Full Photo'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Material Comparison Card */}
              {activeComparison && activeComparison.items.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-slate-900/95 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-400">
                      <Scale className="h-3.5 w-3.5" />
                      <span>
                        {isUr
                          ? `قیمتوں کا موازنہ (${activeComparison.areaSqFt} Sq.Ft)`
                          : `Price Comparison (${activeComparison.areaSqFt} Sq.Ft)`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveComparison(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {activeComparison.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/80 border border-white/10 px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{item.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {item.origin} • {item.materialType} • Rs. {item.ratePerSqFt}/sqft
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                          <div className="text-xs font-extrabold text-emerald-400">
                            Rs. {item.estimatedTotalPKR.toLocaleString()}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsDrawerOpen(false);
                                router.push(`/product-detail/${encodeURIComponent(item.id)}`);
                              }}
                              className="text-[10px] text-sky-300 hover:underline cursor-pointer"
                            >
                              {isUr ? 'تصویر / تفصیل' : 'Photo'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsDrawerOpen(false);
                                router.push(`/order/${encodeURIComponent(item.id)}?calc=simple`);
                              }}
                              className="text-[10px] text-amber-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>{isUr ? 'حساب لگائیں' : 'Calculate'}</span>
                              <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Step-by-Step Guide Card */}
              {activeGuide && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
                      <Calculator className="h-3.5 w-3.5" />
                      <span>{isUr ? activeGuide.titleUr : activeGuide.titleEn}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveGuide(null)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-200 leading-relaxed">
                    {(isUr ? activeGuide.stepsUr : activeGuide.stepsEn).map((step, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Interactive Chemicals, Service Providers & Regional Representatives Card */}
              {activeAppInfo &&
                (activeAppInfo.chemicals.length > 0 ||
                  activeAppInfo.serviceProviders.length > 0 ||
                  activeAppInfo.representatives.length > 0) && (
                  <div className="rounded-xl border border-sky-500/40 bg-slate-900/95 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-300">
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>
                          {isUr ? 'کیمیکلز، کاریگر اور علاقائی نمائندے' : 'Chemicals, Fixers & Representatives'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveAppInfo(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {activeAppInfo.chemicals.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold text-amber-300 flex items-center justify-between">
                          <span>{isUr ? 'فکسنگ کیمیکلز و ٹولز' : 'Fixing Chemicals & Tools'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsDrawerOpen(false);
                              router.push('/products?tab=tool_chemical');
                            }}
                            className="text-sky-300 hover:underline cursor-pointer"
                          >
                            {isUr ? 'سب دیکھیں' : 'View All'}
                          </button>
                        </div>
                        {activeAppInfo.chemicals.map((ch) => (
                          <div
                            key={ch.id}
                            className="flex items-center justify-between text-[11px] rounded-lg bg-slate-950/80 border border-white/10 px-2.5 py-1.5"
                          >
                            <span className="font-semibold text-white truncate">{ch.name}</span>
                            <span className="font-bold text-emerald-400 shrink-0 tabular-nums">
                              Rs. {Number(ch.pricePKR || 0).toLocaleString()}/{ch.unit || 'unit'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeAppInfo.serviceProviders.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold text-amber-300 flex items-center justify-between">
                          <span>{isUr ? 'ماہر فکسرز، پالشرز و سوزوکی' : 'Fixers, Polishers & Drivers'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsDrawerOpen(false);
                              router.push('/services');
                            }}
                            className="text-sky-300 hover:underline cursor-pointer"
                          >
                            {isUr ? 'سروسز پیج' : 'Services Page'}
                          </button>
                        </div>
                        {activeAppInfo.serviceProviders.map((sp) => (
                          <div
                            key={sp.id}
                            className="rounded-lg bg-slate-950/80 border border-white/10 px-2.5 py-1.5 space-y-0.5"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-white">{sp.name}</span>
                              <span className="text-[10px] text-amber-300">{sp.service}</span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-300">
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3 text-emerald-400" />
                                {sp.phone}
                              </span>
                              {sp.jobs && sp.jobs[0] && (
                                <span className="text-emerald-400 font-semibold">
                                  {sp.jobs[0].title}: Rs. {sp.jobs[0].pricePKR ?? sp.jobs[0].price}/{sp.jobs[0].unit}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeAppInfo.representatives.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold text-amber-300 flex items-center justify-between">
                          <span>{isUr ? 'علاقائی نمائندے' : 'Regional Representatives'}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsDrawerOpen(false);
                              router.push('/representatives');
                            }}
                            className="text-sky-300 hover:underline cursor-pointer"
                          >
                            {isUr ? 'وزٹ بک کریں' : 'Book Visit'}
                          </button>
                        </div>
                        {activeAppInfo.representatives.map((rep) => (
                          <div
                            key={rep.id}
                            className="flex items-center justify-between text-[11px] rounded-lg bg-slate-950/80 border border-white/10 px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {isUr && rep.nameUr ? rep.nameUr : rep.nameEn}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">{rep.regionEn}</div>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                              {rep.phone}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              <div ref={scrollEndRef} />
            </div>

            {/* Quick Action Bar + Text Input Fallback */}
            <div className="p-2.5 border-t border-white/10 bg-slate-900/80 space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {[
                  { icon: Layers, label: isUr ? 'ماربل ریٹ' : 'Marble', msg: 'لوکل اور امپورٹڈ ماربل کے ریٹ بتائیں' },
                  { icon: Sparkles, label: isUr ? 'گرینائٹ' : 'Granite', msg: 'کچن اور سیڑھی کے لیے گرینائٹ دکھائیں' },
                  { icon: Wrench, label: isUr ? 'کیمیکلز و کاریگر' : 'Chemicals & Fixers', msg: 'فکسنگ کیمیکلز، ٹولز اور ماہر فکسرز و پالشرز کی تفصیل دکھائیں' },
                  { icon: UserCheck, label: isUr ? 'نمائندے / بلڈ' : 'Reps & Build', msg: 'علاقائی نمائندے، بلڈ یور ہوم اور ایپ کے تمام فیچرز بتائیں' },
                  { icon: Calculator, label: isUr ? 'سیڑھی / کچن' : 'Calculators', msg: 'مجھے سیڑھیوں کے کیلکولیٹر پر لے جائیں اور طریقہ سمجھائیں' },
                  { icon: Scale, label: isUr ? 'موازنہ' : 'Compare', msg: 'زیارت وائٹ اور سنی وائٹ کا موازنہ کر کے دکھائیں' },
                ].map((q) => {
                  const IconComp = q.icon;
                  return (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => {
                        if (status === 'connected' && liveSessionRef.current) {
                          appendTranscript('user', q.msg);
                          try {
                            liveSessionRef.current.sendClientContent({
                              turns: [{ role: 'user', parts: [{ text: q.msg }] }],
                              turnComplete: true,
                            });
                          } catch {
                            // session closed; the next tap retries
                          }
                        } else {
                          startLiveSession(q.msg);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-amber-500/20 border border-white/10 text-[10px] font-semibold text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <IconComp className="h-3 w-3 text-amber-400" />
                      <span>{q.label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSendText} className="flex items-center gap-1.5">
                <Input
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={
                    isUr
                      ? 'بولیں یا یہاں اپنا سوال لکھیں...'
                      : 'Speak or type your question here...'
                  }
                  className="h-9 bg-slate-950 border-white/15 text-xs text-white placeholder:text-slate-400"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-9 w-9 shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950"
                  title={isUr ? 'بھیجیں' : 'Send'}
                >
                  <Send className="h-4 w-4" />
                </Button>
                {status !== 'connected' && status !== 'connecting' && (
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => startLiveSession()}
                    className="h-9 w-9 shrink-0 bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                    title={isUr ? 'لائیو شروع کریں' : 'Start Live Voice'}
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                )}
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
