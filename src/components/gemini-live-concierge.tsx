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
import { getPortalGuide, type PortalGuidePayload } from '@/lib/live-guide-data';
import { saveOrder } from '@/lib/admin-actions';
import config from '@/lib/config.json';
import {
  buildLiveSystemInstruction,
  compareCatalogMaterials,
  getAppOverview,
  resolveRoute,
  searchCatalog,
  LIVE_FUNCTION_DECLARATIONS,
  type FullAppSnapshot,
} from '@/lib/live-concierge-logic';
import { fetchLiveAppSnapshot, type LiveSnapshot } from '@/lib/live-snapshot';
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import type { RequirementType } from '@/lib/types';
import { cn } from '@/lib/utils';

type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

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
  pricingUnit?: 'per_sqft' | 'per_piece';
  isPerPiece?: boolean;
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

// NOTE: the @google/genai SDK's `Blob` is NOT a DOM Blob — it is
// `{ data: <base64 string>, mimeType: string }`. Passing a DOM Blob here
// made `session.sendRealtimeInput()` throw "Unsupported mime type:
// undefined" on EVERY mic frame (the SDK reads `.mimeType`, which a DOM
// Blob does not have), so no voice audio ever reached Gemini while the UI
// still showed "Listening...". This restores the base64 form the Dec 1
// version used.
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

const MIC_WORKLET_CODE = `
class PcmMicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs && inputs[0] && inputs[0][0];
    if (input && input.length > 0) {
      let i = 0;
      while (i < input.length) {
        const take = Math.min(input.length - i, this._buffer.length - this._offset);
        this._buffer.set(input.subarray(i, i + take), this._offset);
        this._offset += take;
        i += take;
        if (this._offset >= this._buffer.length) {
          const out = new Float32Array(this._buffer);
          this.port.postMessage(out, [out.buffer]);
          this._offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm-mic-capture', PcmMicCaptureProcessor);
`;

async function requestMicrophoneStream(
  timeoutMs = 8000
): Promise<{ stream: MediaStream | null; errorReason: string | null }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { stream: null, errorReason: 'unsupported' };
  }

  let timedOut = false;
  let timeoutId: number | null = null;

  const acquire = async (): Promise<{ stream: MediaStream | null; errorReason: string | null }> => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (timedOut) {
        s.getTracks().forEach((t) => t.stop());
        return { stream: null, errorReason: 'timeout' };
      }
      return { stream: s, errorReason: null };
    } catch (primaryErr: any) {
      const name = String(primaryErr?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        return { stream: null, errorReason: 'denied' };
      }
      // Fallback to unconstrained audio for devices/headsets that reject echoCancellation constraints
      try {
        const fallback = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (timedOut) {
          fallback.getTracks().forEach((t) => t.stop());
          return { stream: null, errorReason: 'timeout' };
        }
        return { stream: fallback, errorReason: null };
      } catch (fallbackErr: any) {
        const fbName = String(fallbackErr?.name || '');
        if (fbName === 'NotAllowedError' || fbName === 'PermissionDeniedError' || fbName === 'SecurityError') {
          return { stream: null, errorReason: 'denied' };
        }
        if (fbName === 'NotFoundError' || fbName === 'DevicesNotFoundError') {
          return { stream: null, errorReason: 'not_found' };
        }
        return { stream: null, errorReason: 'failed' };
      }
    }
  };

  const result = await Promise.race([
    acquire(),
    new Promise<{ stream: MediaStream | null; errorReason: string | null }>((resolve) => {
      timeoutId = window.setTimeout(() => {
        timedOut = true;
        resolve({ stream: null, errorReason: 'timeout' });
      }, timeoutMs);
    }),
  ]);

  if (timeoutId !== null) {
    window.clearTimeout(timeoutId);
  }
  return result;
}

const HIDDEN_PREFIXES = ['/dashboard', '/admin', '/representative', '/supplier'];

// GUIDE CHARACTER WALKTHROUGH: after a voice fill lands, the approved
// female cartoon guide walks the customer through the steps that were
// just filled, in order — size fields, then edges/backsplash, then Save,
// which she presses in front of the customer. She points at the same
// [data-guide-step] regions and amber ring the calculator voice guide
// uses (Save is found by its label, so it works in every calculator,
// including the simple one where Save sits outside the regions). Only
// for calculators that carry those regions. Timers are cleared if a new
// fill arrives, so a second fill never stacks two walkthroughs.
interface GuideWalkStep {
  stepId: string;
  captionUr: string;
  press?: boolean;
}

const GUIDE_WALK_TIMERS: number[] = [];

function scheduleVoiceGuideWalkthrough(
  calcType: string,
  filled: { size: boolean; edges: boolean }
) {
  if (typeof window === 'undefined') return;
  if (
    calcType !== 'kitchen' &&
    calcType !== 'vanity' &&
    calcType !== 'stairs' &&
    calcType !== 'simple'
  )
    return;
  GUIDE_WALK_TIMERS.forEach((t) => window.clearTimeout(t));
  GUIDE_WALK_TIMERS.length = 0;
  const steps: GuideWalkStep[] = [];
  // Simple calculator keeps its size in step 3 (step 2 is the unit row);
  // kitchen / vanity / stairs keep it in step 2.
  if (filled.size) {
    steps.push({
      stepId: calcType === 'simple' ? '3' : '2',
      captionUr: 'یہ آپ کی لمبائی اور چوڑائی ہے — یہاں لکھی ہے، یہ آپ کی ضرورت ہے',
    });
  }
  if (filled.edges) {
    steps.push({
      stepId: '3',
      captionUr: 'یہ آپ کی ایج اور بیک سپلیش ہے — یہاں لگی ہے',
    });
  }
  steps.push({
    stepId: 'save',
    captionUr: 'یہ سیو بٹن ہے — میں نے یہ بٹن دبایا، آپ کا بل تیار ہے',
    press: true,
  });
  // The calculator remounts on the voice fill (~350ms) and the dialog may
  // still be opening, so start after a beat and space the steps so each
  // caption can be read.
  steps.forEach((step, i) => {
    GUIDE_WALK_TIMERS.push(
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('stone-expert:guide-step', { detail: step })
        );
      }, 1100 + i * 3000)
    );
  });
}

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
  const { requirements, customerInfo, setCustomerInfo, updateRequirement, selectedMarble, costs, requestOpenCalculator, calculatorOpenRequest } =
    useCalculation();

  const isInternalPortal = HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  const [status, setStatus] = useState<ConnectionStatus>('idle');
  // Which connect step is in progress, shown in the welcome card while
  // connecting so a stuck connect can be pinpointed live (mic prompt, token
  // fetch, or the Live session itself).
  const [connectPhase, setConnectPhase] = useState<'mic' | 'token' | 'connect' | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // MINIMISED BY DEFAULT (audit defects 19 + 22): the widget must show only
  // the small floating button on page load — the big welcome card used to
  // cover page content on every page (e.g. the first card on /renovation)
  // and half a phone screen. The card is kept for the dismiss flow but is
  // hidden until the visitor opens the drawer from the button.
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  const [micError, setMicError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [activeGuide, setActiveGuide] = useState<PortalGuidePayload | null>(null);
  const [activeComparison, setActiveComparison] = useState<ComparisonCardData | null>(null);
  const [activeProducts, setActiveProducts] = useState<ProductPreviewItem[]>([]);
  // Category the drawer cards belong to (when the customer named a category),
  // so the drawer can offer "View all N in this category" — the full View All
  // page, not just the few cards shown here.
  const [activeCategory, setActiveCategory] = useState<{ name: string; total: number } | null>(null);
  const [activeAppInfo, setActiveAppInfo] = useState<ActiveAppInfoState | null>(null);
  const [lastNavLabel, setLastNavLabel] = useState<string | null>(null);
  // Bill the assistant just made (place_order): shown as a card with two
  // WhatsApp buttons — the customer taps to send (a real user gesture, so
  // the browser lets wa.me open). Never auto-opened from a tool callback.
  const [orderBill, setOrderBill] = useState<{
    orderId: string;
    totalPKR: number;
    customerName: string;
    customerPhone: string;
    businessUrl: string;
    clientUrl: string;
  } | null>(null);

  // Direct Gemini Live session (no relay server). The ephemeral token is
  // minted per session from /api/live-token and used as the SDK apiKey.
  const aiClientRef = useRef<GoogleGenAI | null>(null);
  const liveSessionRef = useRef<Session | null>(null);
  // Live catalog + orders snapshot, loaded client-side from Firestore
  // (live-snapshot.ts) at session start; tool handlers read from here.
  const snapshotRef = useRef<LiveSnapshot | null>(null);
  const welcomeSentRef = useRef<boolean>(false);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletBlobUrlRef = useRef<string | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const pendingAudioChunksRef = useRef<string[]>([]);
  const autoStartedRef = useRef<boolean>(false);
  const userEndedRef = useRef<boolean>(false);
  const lastVoiceUiUpdateRef = useRef<number>(0);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const isConnectedRef = useRef<boolean>(false);
  const transcriptsRef = useRef<TranscriptEntry[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  // Guards for the connect watchdog (see startLiveSession): each attempt gets
  // a generation id, and a 20s timer fails only the attempt it was started
  // for. A late success from a superseded or timed-out attempt is closed
  // instead of flipping the widget to 'connected'.
  const connectGenRef = useRef(0);
  const connectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectTimedOutRef = useRef(false);
  // Token prefetched on clear intent signals only (hover / pointerdown /
  // touchstart on the voice entry buttons) — never on page load. The token
  // is single-use and may only start a session within 60s of minting, so a
  // prefetch older than ~45s is discarded and refetched at connect time.
  const prefetchedTokenRef = useRef<{ promise: Promise<string>; startedAt: number } | null>(null);
  // Logs the first realtime-input send failure only, so a mic regression
  // can never again fail silently for weeks.
  const realtimeSendErrorLoggedRef = useRef(false);

  const pathnameRef = useRef(pathname);
  const languageRef = useRef(language);
  const reqCountRef = useRef(requirements.length);
  const requirementsRef = useRef(requirements);
  const customerInfoRef = useRef(customerInfo);
  const selectedMarbleRef = useRef(selectedMarble);
  const updateRequirementRef = useRef(updateRequirement);
  const requestOpenCalculatorRef = useRef(requestOpenCalculator);
  const calculatorOpenRequestRef = useRef(calculatorOpenRequest);
  // Last navigation the VOICE itself made (path + time) — the live-screen
  // push skips those, because the model already knows where it navigated.
  const voiceNavRef = useRef<{ path: string; at: number } | null>(null);
  // Last live-screen note pushed into the session, so the same screen is
  // never announced twice.
  const lastScreenPushRef = useRef('');
  const setCustomerInfoRef = useRef(setCustomerInfo);
  const costsRef = useRef(costs);
  // Last calculator fill_calculator opened by itself (calculator + marble),
  // so a retry while the page is still loading does not re-navigate in a loop.
  const pendingCalcOpenRef = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    transcriptsRef.current = transcripts;
  }, [transcripts]);

  // Active product for the system instruction, from the current URL.
  const activeProductFromPath = useCallback(() => {
    const snap = snapshotRef.current?.app;
    if (!snap) return null;
    const match = pathnameRef.current.match(/\/product-detail\/([^/?#]+)/);
    if (!match) return null;
    const id = decodeURIComponent(match[1]).toLowerCase();
    const marble = snap.marbles.find((m) => m.id.toLowerCase() === id);
    if (marble) return { id: marble.id, name: marble.name };
    const fixing = snap.fixingMaterials.find((f) => f.id.toLowerCase() === id);
    if (fixing) return { id: fixing.id, name: fixing.name };
    return null;
  }, []);

  // LIVE SCREEN PUSH: when the customer moves to another screen by
  // tapping (not by the assistant), the model would otherwise keep
  // answering about the old screen. Push a silent context note into the
  // live session so its next answer matches the screen the customer is
  // looking at RIGHT NOW. turnComplete:false means no reply is
  // generated — it is context only, never read aloud. Navigations the
  // voice itself just made are skipped: the model already knows them.
  useEffect(() => {
    pathnameRef.current = pathname;
    const session = liveSessionRef.current;
    if (!session || !isConnectedRef.current) return;
    const nav = voiceNavRef.current;
    if (nav && nav.path === pathname && Date.now() - nav.at < 5000) return;
    const product = activeProductFromPath();
    const openCalc = calculatorOpenRequestRef.current;
    const parts = [`path: ${pathname}`];
    if (product) parts.push(`product: ${product.name}`);
    if (openCalc) parts.push(`calculator last opened: ${openCalc.type} (marble ${openCalc.marbleId})`);
    const label = parts.join(' · ');
    if (label === lastScreenPushRef.current) return;
    lastScreenPushRef.current = label;
    void session
      .sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `SYSTEM — live screen changed. Do NOT read this aloud and do NOT reply to it. The customer is now looking at: ${label}. From now on, talk ONLY about this screen. Before describing anything on it, call inspect_current_context for the fresh values.`,
              },
            ],
          },
        ],
        turnComplete: false,
      })
      .catch(() => {});
  }, [pathname, activeProductFromPath]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    reqCountRef.current = requirements.length;
    requirementsRef.current = requirements;
  }, [requirements]);

  useEffect(() => {
    customerInfoRef.current = customerInfo;
  }, [customerInfo]);

  useEffect(() => {
    selectedMarbleRef.current = selectedMarble;
  }, [selectedMarble]);

  useEffect(() => {
    updateRequirementRef.current = updateRequirement;
    setCustomerInfoRef.current = setCustomerInfo;
    requestOpenCalculatorRef.current = requestOpenCalculator;
    calculatorOpenRequestRef.current = calculatorOpenRequest;
  }, [updateRequirement, setCustomerInfo, requestOpenCalculator, calculatorOpenRequest]);

  useEffect(() => {
    costsRef.current = costs;
  }, [costs]);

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
  }, [transcripts, activeGuide, activeComparison, activeProducts, activeAppInfo, orderBill]);

  // No page_context push is needed any more: the direct session reads the
  // live path, language and quotation straight from refs whenever a tool
  // runs (inspect_current_context), and the snapshot is refreshed per session.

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

  const cleanupSession = useCallback(
    (opts?: { unexpected?: boolean; explicitUserEnd?: boolean }) => {
      const wasUnexpected = opts?.unexpected === true;
      if (!wasUnexpected) {
        userEndedRef.current = true;
        if (opts?.explicitUserEnd && typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('stone_expert_user_ended', 'true');
          } catch {}
        }
      }
      isConnectedRef.current = false;
      pendingAudioChunksRef.current = [];
      setNeedsAudioUnlock(false);
      stopAudioPlayback();

      // Close the direct Gemini Live session (no relay, no reconnect timers).
      if (liveSessionRef.current) {
        try {
          liveSessionRef.current.close();
        } catch {
          // already closed
        }
        liveSessionRef.current = null;
      }
      aiClientRef.current = null;

      if (mediaSourceRef.current) {
        try {
          mediaSourceRef.current.disconnect();
        } catch {
          // ignore
        }
        mediaSourceRef.current = null;
      }

      if (workletNodeRef.current) {
        try {
          workletNodeRef.current.port.onmessage = null;
          workletNodeRef.current.disconnect();
        } catch {
          // ignore
        }
        workletNodeRef.current = null;
      }

      if (workletBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(workletBlobUrlRef.current);
        } catch {
          // ignore
        }
        workletBlobUrlRef.current = null;
      }

      if (processorRef.current) {
        try {
          processorRef.current.onaudioprocess = null;
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
        processorRef.current = null;
      }

      if (silentGainRef.current) {
        try {
          silentGainRef.current.disconnect();
        } catch {
          // ignore
        }
        silentGainRef.current = null;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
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

      if (connectTimeoutRef.current) {
        clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }

      welcomeSentRef.current = false;

      setConnectPhase(null);
      setIsModelSpeaking(false);
      setIsUserSpeaking(false);
      setMicLevel(0);
      setMicError(null);

      if (wasUnexpected) {
        setErrorMessage(
          languageRef.current === 'ur'
            ? 'لائیو وائس کنکشن منقطع ہو گیا تھا۔ دوبارہ بات کرنے کے لیے نیچے بٹن دبائیں۔'
            : 'Live Voice disconnected. Tap below to reconnect.'
        );
        setStatus('error');
      } else {
        setStatus('idle');
      }
    },
    [stopAudioPlayback]
  );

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

  const schedulePcm24kChunkNow = useCallback((outCtx: AudioContext, base64Audio: string) => {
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

  const flushPendingAudioChunks = useCallback(() => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx || outCtx.state !== 'running') return;
    if (pendingAudioChunksRef.current.length === 0) return;
    const queued = pendingAudioChunksRef.current.splice(0, pendingAudioChunksRef.current.length);
    nextStartTimeRef.current = 0;
    for (const chunk of queued) {
      schedulePcm24kChunkNow(outCtx, chunk);
    }
  }, [schedulePcm24kChunkNow]);

  const playPcm24kChunk = useCallback(
    (base64Audio: string) => {
      const outCtx = outputAudioCtxRef.current;
      if (!outCtx) return;

      if (outCtx.state === 'suspended') {
        // Browser autoplay policy suspended output before first user gesture.
        // Buffer chunks cleanly so first tap plays the live greeting immediately.
        if (pendingAudioChunksRef.current.length < 160) {
          pendingAudioChunksRef.current.push(base64Audio);
        }
        setNeedsAudioUnlock(true);
        outCtx
          .resume()
          .then(() => {
            if (outCtx.state === 'running') {
              setNeedsAudioUnlock(false);
              flushPendingAudioChunks();
            }
          })
          .catch(() => {});
        return;
      }

      if (pendingAudioChunksRef.current.length > 0) {
        flushPendingAudioChunks();
      }
      schedulePcm24kChunkNow(outCtx, base64Audio);
    },
    [flushPendingAudioChunks, schedulePcm24kChunkNow]
  );

  const handleServerUiAction = useCallback(
    (msg: Record<string, any>) => {
      if (msg.action === 'navigate' && typeof msg.url === 'string') {
        const label = languageRef.current === 'ur' ? msg.labelUr || msg.url : msg.labelEn || msg.url;
        setLastNavLabel(String(label));
        if (msg.guideTopic) {
          setActiveGuide(getPortalGuide(String(msg.guideTopic)));
        }
        const targetUrl = String(msg.url);

        let scrollTarget = msg.scrollTarget ? String(msg.scrollTarget) : undefined;
        if (!scrollTarget && typeof window !== 'undefined') {
          try {
            const parsed = new URL(targetUrl, window.location.origin);
            if (parsed.hash && parsed.hash.length > 1) {
              scrollTarget = parsed.hash.slice(1);
            } else if (msg.focusCategory) {
              scrollTarget = `category-${String(msg.focusCategory)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')}`;
            }
          } catch {
            // ignore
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

        if (msg.openLightbox || msg.shouldMinimizeDrawer !== false) {
          setIsDrawerOpen(false);
        }
      } else if (msg.action === 'show_products' && Array.isArray(msg.products)) {
        setActiveProducts(msg.products);
      } else if (msg.action === 'show_app_info') {
        setActiveAppInfo({
          chemicals: Array.isArray(msg.chemicals) ? msg.chemicals : [],
          serviceProviders: Array.isArray(msg.serviceProviders) ? msg.serviceProviders : [],
          representatives: Array.isArray(msg.representatives) ? msg.representatives : [],
        });
      } else if (msg.action === 'show_comparison' && msg.comparison) {
        setActiveComparison(msg.comparison);
      } else if (msg.action === 'show_guide' && msg.topic) {
        setActiveGuide(getPortalGuide(String(msg.topic)));
      } else if (msg.action === 'switch_language' || msg.action === 'set_language') {
        setLanguage(msg.language === 'en' ? 'en' : 'ur');
      }
    },
    [router, setLanguage]
  );

  // Stream the microphone straight to the direct Gemini Live session at
  // 16kHz PCM. Uses the device's native hardware AudioContext sample rate
  // and downsamples cleanly to 16kHz, preferring AudioWorkletNode with a
  // ScriptProcessorNode fallback so Chromium/Safari/mobile mics never go silent.
  const startMicStreaming = useCallback((micStream: MediaStream) => {
    const InputAudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    let inCtx = inputAudioCtxRef.current;
    if (!inCtx || inCtx.state === 'closed') {
      inCtx = new InputAudioCtx();
      inputAudioCtxRef.current = inCtx;
    }

    if (inCtx.state === 'suspended') {
      inCtx.resume().catch(() => {});
    }

    if (mediaSourceRef.current) {
      try {
        mediaSourceRef.current.disconnect();
      } catch {}
      mediaSourceRef.current = null;
    }
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {}
      workletNodeRef.current = null;
    }
    if (workletBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(workletBlobUrlRef.current);
      } catch {}
      workletBlobUrlRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {}
      silentGainRef.current = null;
    }

    const source = inCtx.createMediaStreamSource(micStream);
    const silentGain = inCtx.createGain();
    // Non-zero microscopic gain prevents Chromium from pruning the capture graph
    silentGain.gain.value = 0.00001;

    mediaSourceRef.current = source;
    silentGainRef.current = silentGain;

    const handlePcmFrame = (rawChannel: Float32Array) => {
      if (!isConnectedRef.current || isMutedRef.current) {
        if (Date.now() - lastVoiceUiUpdateRef.current > 200) {
          lastVoiceUiUpdateRef.current = Date.now();
          setIsUserSpeaking(false);
          setMicLevel(0);
        }
        return;
      }
      if (inCtx && inCtx.state === 'suspended') {
        inCtx.resume().catch(() => {});
      }
      const session = liveSessionRef.current;
      if (!session) return;

      const now = Date.now();
      if (now - lastVoiceUiUpdateRef.current > 120) {
        lastVoiceUiUpdateRef.current = now;
        let sumSq = 0;
        let samples = 0;
        for (let i = 0; i < rawChannel.length; i += 4) {
          sumSq += rawChannel[i] * rawChannel[i];
          samples += 1;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, samples));
        const level = Math.min(100, Math.round(rms * 550));
        setMicLevel(level);
        setIsUserSpeaking(rms > 0.012);
      }

      const downsampled = downsampleFloat32To16k(rawChannel, inCtx.sampleRate);
      const base64 = float32ToPcm16Base64(downsampled);
      try {
        // Direct Gemini Live realtime input (16kHz PCM, base64 — the SDK
        // expects { data, mimeType }, NOT a DOM Blob).
        void session.sendRealtimeInput({
          audio: { data: base64, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch (err) {
        // Log the first failure only: silently dropping mic frames hid a
        // total voice outage before, so a send error must stay visible.
        if (!realtimeSendErrorLoggedRef.current) {
          realtimeSendErrorLoggedRef.current = true;
          console.error('[live-voice] sendRealtimeInput failed:', err);
        }
        // session closing; the next frame retries once reconnected
      }
    };

    const attachScriptProcessorFallback = () => {
      if (!inCtx || inCtx.state === 'closed' || mediaSourceRef.current !== source) return;
      const processor = inCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inCtx.destination);
      processor.onaudioprocess = (e) => {
        handlePcmFrame(e.inputBuffer.getChannelData(0));
      };
    };

    if (typeof AudioWorkletNode !== 'undefined' && inCtx.audioWorklet) {
      try {
        const blob = new Blob([MIC_WORKLET_CODE], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        workletBlobUrlRef.current = blobUrl;
        inCtx.audioWorklet
          .addModule(blobUrl)
          .then(() => {
            if (!inCtx || inCtx.state === 'closed' || mediaSourceRef.current !== source) {
              return;
            }
            try {
              const workletNode = new AudioWorkletNode(inCtx, 'pcm-mic-capture', {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                channelCount: 1,
              });
              workletNodeRef.current = workletNode;
              workletNode.port.onmessage = (ev: MessageEvent) => {
                const frame = ev.data;
                if (frame instanceof Float32Array) {
                  handlePcmFrame(frame);
                }
              };
              source.connect(workletNode);
              workletNode.connect(silentGain);
              silentGain.connect(inCtx.destination);
            } catch {
              attachScriptProcessorFallback();
            }
          })
          .catch(() => {
            attachScriptProcessorFallback();
          });
      } catch {
        attachScriptProcessorFallback();
      }
    } else {
      attachScriptProcessorFallback();
    }

    // If the OS/browser interrupts the microphone track (e.g. Bluetooth switch or mobile focus),
    // automatically re-acquire the mic so Listening never silently dies.
    const micTrack = micStream.getAudioTracks()[0];
    if (micTrack) {
      micTrack.onended = () => {
        if (userEndedRef.current || !isConnectedRef.current) return;
        requestMicrophoneStream(8000).then(({ stream: freshStream }) => {
          if (!freshStream) {
            setMicAvailable(false);
            return;
          }
          if (userEndedRef.current) {
            freshStream.getTracks().forEach((t) => t.stop());
            return;
          }
          mediaStreamRef.current = freshStream;
          setMicAvailable(true);
          setMicError(null);
          startMicStreaming(freshStream);
        });
      };
    }
  }, []);

  const enableMicrophone = useCallback(async () => {
    try {
      if (outputAudioCtxRef.current?.state === 'suspended') {
        await outputAudioCtxRef.current.resume().catch(() => {});
        if (outputAudioCtxRef.current.state === 'running') {
          setNeedsAudioUnlock(false);
          flushPendingAudioChunks();
        }
      }
      if (inputAudioCtxRef.current?.state === 'suspended') {
        await inputAudioCtxRef.current.resume().catch(() => {});
      }

      const existingTrack = mediaStreamRef.current?.getAudioTracks()[0];
      if (existingTrack && existingTrack.readyState === 'live') {
        setMicAvailable(true);
        setMicError(null);
        setIsMuted(false);
        isMutedRef.current = false;
        if (!workletNodeRef.current && !processorRef.current && mediaStreamRef.current) {
          startMicStreaming(mediaStreamRef.current);
        }
        return true;
      }

      const { stream, errorReason } = await requestMicrophoneStream(8000);
      if (!stream) {
        setMicAvailable(false);
        setIsMuted(true);
        isMutedRef.current = true;
        setMicError(
          errorReason === 'denied'
            ? languageRef.current === 'ur'
              ? 'براؤزر میں مائیکروفون کی اجازت بند ہے۔ ایڈریس بار کے لاک آئیکن سے مائیک آن کریں۔'
              : 'Microphone permission is blocked in your browser. Allow mic access in the address bar.'
            : languageRef.current === 'ur'
              ? 'مائیکروفون نہیں مل سکا۔ براہ کرم مائیک چیک کر کے دوبارہ کوشش کریں۔'
              : 'Microphone could not be started. Please check your mic and try again.'
        );
        return false;
      }

      if (userEndedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      mediaStreamRef.current = stream;
      setMicAvailable(true);
      setMicError(null);
      setIsMuted(false);
      isMutedRef.current = false;
      startMicStreaming(stream);
      return true;
    } catch {
      return false;
    }
  }, [flushPendingAudioChunks, startMicStreaming]);

  const unlockAudioAndMic = useCallback(async () => {
    const outCtx = outputAudioCtxRef.current;
    if (outCtx && outCtx.state === 'suspended') {
      try {
        await outCtx.resume();
      } catch {}
    }
    if (outCtx && outCtx.state === 'running') {
      setNeedsAudioUnlock(false);
      flushPendingAudioChunks();
    }
    // The input context was created during gesture-less auto-start, so on
    // mobile Chrome it starts suspended and the mic graph built on it never
    // delivers a frame. Resume it here (this runs inside a user gesture)
    // and rebuild the capture graph on the now-running context; merely
    // resuming is not enough, because the old graph was built suspended.
    const inCtx = inputAudioCtxRef.current;
    const wasSuspended = inCtx?.state === 'suspended';
    if (inCtx && wasSuspended) {
      try {
        await inCtx.resume();
      } catch {}
    }
    const existingTrack = mediaStreamRef.current?.getAudioTracks()[0];
    if (!existingTrack || existingTrack.readyState !== 'live') {
      await enableMicrophone();
    } else if (
      wasSuspended &&
      inputAudioCtxRef.current?.state === 'running' &&
      mediaStreamRef.current
    ) {
      startMicStreaming(mediaStreamRef.current);
    }
  }, [enableMicrophone, flushPendingAudioChunks, startMicStreaming]);

  // ---- Direct Gemini Live connection (no /api/live-ws relay) ----

  // Mints a 30-min ephemeral token from /api/live-token. Throws an error
  // with .kind = 'token' (HTTP 502/empty = key problem, shown distinctly),
  // 'timeout' (10s abort), or 'network'. The HTTP status is attached as
  // .status so the connect failure can tell "key not configured on the
  // server" (500) apart from "voice service unreachable" (502) — without
  // that distinction every failure looked like the same "Connection Error".
  const fetchLiveToken = useCallback(async (timeoutMs = 10000): Promise<string> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      // A body is required: a body-less POST sends no Content-Length and
      // Google's frontend (Firebase App Hosting) rejects it with
      // 411 Length Required before it ever reaches the route.
      const res = await fetch('/api/live-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: controller.signal,
      });
      if (!res.ok) {
        const err: any = new Error(`token_http_${res.status}`);
        err.kind = 'token';
        err.status = res.status;
        throw err;
      }
      const data = await res.json().catch(() => ({}));
      const token = typeof data?.token === 'string' ? data.token : '';
      if (!token) {
        const err: any = new Error('token_empty');
        err.kind = 'token';
        throw err;
      }
      return token;
    } catch (e: any) {
      if (e?.kind === 'token') throw e;
      const err: any = new Error(e?.name === 'AbortError' ? 'token_timeout' : 'token_network');
      err.kind = e?.name === 'AbortError' ? 'timeout' : 'network';
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  // Begin minting a token ahead of the click when the visitor shows clear
  // intent (hover/press on a voice entry button). Reuses a fresh in-flight
  // or completed prefetch; a failed prefetch clears itself so the real
  // connect attempt mints a new token and surfaces its own error code.
  const prefetchLiveToken = useCallback(() => {
    const existing = prefetchedTokenRef.current;
    if (existing && Date.now() - existing.startedAt <= 45000) return;
    const promise = fetchLiveToken(45000);
    prefetchedTokenRef.current = { promise, startedAt: Date.now() };
    promise.catch(() => {
      if (prefetchedTokenRef.current?.promise === promise) {
        prefetchedTokenRef.current = null;
      }
    });
  }, [fetchLiveToken]);

  // Executes one Gemini function call client-side (the old server relay did
  // this in server.ts). UI effects run directly here; the result object is
  // returned so the model can speak about it.
  const executeToolCall = useCallback(
    async (call: { id?: string; name: string; args?: Record<string, any> }): Promise<Record<string, any>> => {
      const args = (call.args || {}) as Record<string, any>;
      if (!snapshotRef.current) {
        try {
          snapshotRef.current = await fetchLiveAppSnapshot();
        } catch {
          // keep null; handled below
        }
      }
      const snap = snapshotRef.current;
      if (!snap) {
        return { ok: false, error: 'NO_CATALOG', message: 'Catalog is not loaded yet.' };
      }
      const app = snap.app;

      if (call.name === 'navigate_to_page') {
        const routeKey = String(args.route || 'home');
        const resolved = resolveRoute(
          routeKey,
          app,
          args.marbleId ? String(args.marbleId) : undefined,
          args.searchQuery ? String(args.searchQuery) : undefined,
          args.displayMode === 'scroll_to_row' ? 'scroll_to_row' : 'full_view',
          Boolean(args.openLightbox),
          args.area ? String(args.area) : undefined
        );
        handleServerUiAction({
          action: 'navigate',
          url: resolved.url,
          labelUr: resolved.labelUr,
          labelEn: resolved.labelEn,
          guideTopic: resolved.guideTopic,
          scrollTarget: resolved.scrollTarget,
          focusCategory: resolved.focusCategory,
          openLightbox: Boolean(args.openLightbox),
          shouldMinimizeDrawer: resolved.shouldMinimizeDrawer !== false,
        });
        // The model already knows this navigation (it called it) — the
        // live-screen push skips it.
        voiceNavRef.current = { path: new URL(resolved.url, window.location.origin).pathname, at: Date.now() };
        // DIRECT-INTO-CALCULATOR: the URL alone does not open the
        // calculator — the order page only auto-opens it once per
        // marble per session, and a same-URL router.push is a no-op, so
        // a repeat "vanity bana do" left the customer on the order page
        // staring at calculator buttons. Ask the order page to open the
        // calculator dialog itself, on this marble.
        const calcTypeForRoute: Record<string, string> = {
          calculator_simple: 'simple',
          calculator_floor: 'floor',
          calculator_kitchen: 'kitchen',
          calculator_vanity: 'vanity',
          calculator_stairs: 'stairs',
          calculator_window: 'window-sill',
          calculator_labor: 'labor_quote',
        };
        const navCalcType = calcTypeForRoute[routeKey];
        if (navCalcType) {
          const m = resolved.url.match(/^\/order\/([^/?]+)/);
          if (m) {
            requestOpenCalculatorRef.current(
              navCalcType as RequirementType,
              decodeURIComponent(m[1])
            );
          }
        }
        return { navigated: true, url: resolved.url, pageUrdu: resolved.labelUr, pageEnglish: resolved.labelEn };
      }

      if (call.name === 'show_bill') {
        // Open the customer's itemised price breakdown in front of them
        // (the breakdown below the calculator — material, edge, extras,
        // labour, delivery). The detailed A4 Stone Expert bill is NEVER
        // opened for a customer — it lives only in the representative
        // portal and the shop admin.
        const reqs = requirementsRef.current;
        if (!reqs || reqs.length === 0) {
          return {
            ok: false,
            error: 'EMPTY_QUOTATION',
            message:
              'There is nothing in the quotation yet — no size has been filled, so there is no bill to show. Fill the calculator first (length, then width), then offer the bill again.',
          };
        }
        const firstMarbleId =
          (reqs[0] as any)?.marbleId || activeProductFromPath()?.id || '';
        if (!firstMarbleId) {
          return {
            ok: false,
            error: 'NEED_MARBLE',
            message:
              'The quotation has no material attached, so the bill cannot be opened. Ask the customer which marble this is for first.',
          };
        }
        handleServerUiAction({
          action: 'navigate',
          url: `/order/${firstMarbleId}?showBill=1`,
          labelUr: 'حساب کی تفصیل',
          labelEn: 'Calculation Breakdown',
          guideTopic: 'catalog',
          shouldMinimizeDrawer: true,
        });
        voiceNavRef.current = { path: `/order/${firstMarbleId}`, at: Date.now() };
        return {
          ok: true,
          billOpened: true,
          url: `/order/${firstMarbleId}?showBill=1`,
          message:
            'The itemised price breakdown is opening in front of the customer now. Read the grand total aloud from it and ask if they want to buy. Never offer the detailed A4 bill — it is only in the representative portal and the shop admin.',
        };
      }

      if (call.name === 'search_catalog') {
        const res = searchCatalog(
          app,
          args.query ? String(args.query) : undefined,
          args.category ? String(args.category) : undefined
        );
        if (res.marbles.length > 0) {
          setActiveProducts(
            res.marbles.slice(0, 12).map((m) => ({
              id: m.id,
              name: m.name,
              materialType: m.materialType,
              origin: m.origin,
              imageUrl: m.imageUrl,
              priceRangePKR: m.priceRangePKR,
            }))
          );
          // When the customer named a CATEGORY (e.g. Imported Marble),
          // remember it so the drawer can offer the full View All page
          // with every stone in that category.
          const namedCategory =
            typeof args.category === 'string' ? args.category.trim() : '';
          setActiveCategory(
            namedCategory
              ? { name: namedCategory, total: res.totalMarblesMatched || res.marbles.length }
              : null
          );
        }
        if (
          res.serviceProviders.length > 0 ||
          res.representatives.length > 0 ||
          res.fixingMaterialsAndChemicals.length > 0
        ) {
          setActiveAppInfo({
            chemicals: res.fixingMaterialsAndChemicals.slice(0, 6),
            serviceProviders: res.serviceProviders.slice(0, 4),
            representatives: res.representatives.slice(0, 4),
          });
        }
        return res as unknown as Record<string, any>;
      }

      if (call.name === 'get_app_overview') {
        const overview = getAppOverview(app, args.scope ? String(args.scope) : 'all');
        if (overview.serviceProviders || overview.representatives || overview.fixingMaterialsAndTools) {
          setActiveAppInfo({
            chemicals: (overview.fixingMaterialsAndTools || []).slice(0, 6),
            serviceProviders: (overview.serviceProviders || []).slice(0, 4),
            representatives: (overview.representatives || []).slice(0, 4),
          });
        }
        return overview as unknown as Record<string, any>;
      }

      if (call.name === 'inspect_current_context') {
        const qItems = requirementsRef.current.map((r) => ({
          name: r.name,
          type: r.type,
          total: Number(r.total) || 0,
        }));
        // LIVE SCREEN — the page and calculator the customer is looking
        // at RIGHT NOW. Answer ONLY from this snapshot, never from
        // memory: the customer may have moved since the last turn.
        const kitchenReq = [...requirementsRef.current]
          .reverse()
          .find((r) => r.type === 'kitchen') as any;
        const kDetails = (kitchenReq?.details || {}) as Record<string, any>;
        const openCalc = calculatorOpenRequestRef.current;
        return {
          currentPath: pathnameRef.current,
          currentLanguage: languageRef.current,
          liveScreen: {
            path: pathnameRef.current,
            product: activeProductFromPath(),
            openCalculator: openCalc
              ? { type: openCalc.type, marbleId: openCalc.marbleId }
              : null,
            kitchen: kitchenReq
              ? {
                  layout: kDetails.layout || 'straight',
                  topPiece: kDetails.topPiece || null,
                  leftPiece: kDetails.leftPiece || null,
                  rightPiece: kDetails.rightPiece || null,
                  totalPKR: Number(kitchenReq.total || 0),
                }
              : null,
          },
          quotationCount: qItems.length,
          quotationTotalPKR: qItems.reduce((sum, item) => sum + item.total, 0),
          quotationItems: qItems,
          activeProduct: activeProductFromPath(),
        };
      }

      if (call.name === 'compare_materials') {
        const names = Array.isArray(args.materialNames) ? args.materialNames.map(String) : [];
        const area =
          typeof args.areaSqFt === 'number' && args.areaSqFt > 0 ? args.areaSqFt : undefined;
        const comparison = compareCatalogMaterials(app, names, area);
        setActiveComparison(comparison);
        if (args.openComparePage) {
          const firstId = comparison.items[0]?.id || 'ziarat-white';
          handleServerUiAction({
            action: 'navigate',
            url: `/order/${firstId}/compare`,
            labelUr: 'تمام مواد اور قیمتوں کا موازنہ',
            labelEn: 'Material Cost Comparison',
            guideTopic: 'compare',
          });
        }
        return comparison as unknown as Record<string, any>;
      }

      if (call.name === 'explain_calculator_or_comparison') {
        const topic = String(args.topic || 'catalog');
        setActiveGuide(getPortalGuide(topic));
        return { displayedGuideForTopic: topic, ok: true };
      }

      if (call.name === 'switch_app_language') {
        const lang = String(args.language || 'ur') === 'en' ? 'en' : 'ur';
        setLanguage(lang);
        return { switchedTo: lang };
      }

      if (call.name === 'track_order') {
        const q = String(args.query || '').trim().toLowerCase();
        const digits = q.replace(/[^0-9]/g, '');
        const matched = (snap.orders || [])
          .filter((o) => {
            if (!q) return false;
            const phoneDigits = (o.customerPhone || '').replace(/[^0-9]/g, '');
            return (
              (o.id || '').toLowerCase().includes(q) ||
              (o.customerName || '').toLowerCase().includes(q) ||
              (o.customerPhone || '').toLowerCase().includes(q) ||
              (digits.length >= 6 && phoneDigits.includes(digits))
            );
          })
          .slice(0, 5)
          .map((o) => ({
            orderId: o.id,
            customerName: o.customerName,
            stone: o.marbleName,
            quantitySqFt: o.quantity || 0,
            totalPricePKR: o.totalPrice || 0,
            status: o.status,
            date: o.date,
          }));
        return {
          found: matched.length > 0,
          totalMatched: matched.length,
          orders: matched,
          note:
            matched.length > 0
              ? 'Read the matching order status clearly to the customer.'
              : 'No matching order found. Offer to open /track-order or check the Order ID/phone number.',
        };
      }

      if (call.name === 'fill_calculator') {
        const calcType = String(args.calculator || '').trim();
        const validTypes: string[] = ['simple', 'floor', 'stairs', 'window-sill', 'kitchen', 'vanity', 'labor_quote'];
        if (!validTypes.includes(calcType)) {
          return { ok: false, error: 'UNKNOWN_CALCULATOR', message: `No calculator named ${calcType} exists in the app.` };
        }
        const findMarbleById = (id: string) =>
          (app.marbles || []).find((m) => m.id.toLowerCase() === id.toLowerCase());
        const isPerPieceMarble = (m: { materialType?: string | null } | undefined) =>
          ['Vanity', 'Inlay', 'Antique'].includes((m?.materialType || '').trim());
        // SELF-OPENING FILL (2026-12-05 fix): the old code only errored here
        // ("navigate first, then fill"), but the guided flow never opened the
        // vanity calculator at all — and navigate_to_page with a marbleId was
        // hijacked to the product page by resolveRoute — so the assistant had
        // "no access" to any calculator. Now fill opens the calculator itself
        // and tells the model to retry with the same values once it is open.
        const openCalculatorForFill = (
          targetMarbleId: string
        ): Record<string, any> => {
          const routeKey =
            calcType === 'window-sill'
              ? 'calculator_window'
              : calcType === 'labor_quote'
                ? 'calculator_labor'
                : `calculator_${calcType}`;
          const resolved = resolveRoute(routeKey, app, targetMarbleId);
          const key = `${calcType}:${targetMarbleId.toLowerCase()}`;
          const last = pendingCalcOpenRef.current;
          if (!(last && last.key === key && Date.now() - last.at < 15000)) {
            pendingCalcOpenRef.current = { key, at: Date.now() };
            handleServerUiAction({
              action: 'navigate',
              url: resolved.url,
              labelUr: resolved.labelUr,
              labelEn: resolved.labelEn,
              guideTopic: resolved.guideTopic,
              scrollTarget: resolved.scrollTarget,
              focusCategory: resolved.focusCategory,
              openLightbox: false,
              shouldMinimizeDrawer: true,
            });
            voiceNavRef.current = { path: new URL(resolved.url, window.location.origin).pathname, at: Date.now() };
          }
          const targetMarble = findMarbleById(targetMarbleId);
          return {
            ok: false,
            error: 'CALCULATOR_OPENING',
            calculator: calcType,
            marbleId: targetMarbleId,
            material: targetMarble?.name,
            url: resolved.url,
            message: `The ${calcType} calculator is opening now on ${targetMarble?.name || targetMarbleId} (${resolved.url}). The values you sent are NOT filled yet — call fill_calculator again with the SAME values (same length, width, layout, side lengths, sides, backsplash, marbleId) once the calculator is open. If it still says CALCULATOR_OPENING, wait a moment and call it again. Never give up and never just quote a price in words.`,
          };
        };
        // The requirement the fill writes into: the newest requirement of
        // this calculator type. (Restored 2026-12-05: bcbee98 deleted this
        // line, so every fill_calculator call threw "ReferenceError: req is
        // not defined" and no told size ever reached any calculator.)
        const req = [...requirementsRef.current]
          .reverse()
          .find((r) => r.type === (calcType as RequirementType));
        if (!req) {
          const askedId = typeof args.marbleId === 'string' ? args.marbleId.trim() : '';
          const askedMarble = askedId ? findMarbleById(askedId) : undefined;
          const active = activeProductFromPath();
          const activeMarble = active ? findMarbleById(active.id) : undefined;
          const lastReqMarbleId =
            [...requirementsRef.current]
              .reverse()
              .find((r) => (r as any).marbleId)?.marbleId || '';
          const lastMarble = lastReqMarbleId
            ? findMarbleById(String(lastReqMarbleId))
            : undefined;
          const target = askedMarble || activeMarble || lastMarble || undefined;
          if (!target) {
            return {
              ok: false,
              error: 'NEED_MARBLE',
              message:
                calcType === 'vanity'
                  ? 'No vanity calculator is open and no marble was named yet. Ask the customer which MARBLE the vanity should be made from, then call fill_calculator again with that marbleId — the calculator opens on that marble by itself. Never open the calculator on a ready-made vanity product.'
                  : 'No calculator of this type is open and no material was named yet. Ask the customer which marble this is for, then call fill_calculator again with that marbleId — the calculator opens on that marble by itself.',
            };
          }
          if (calcType === 'vanity' && isPerPieceMarble(target)) {
            return {
              ok: false,
              error: 'NEED_MARBLE',
              message: `The material named (${target.name}) is a ready-made fixed-price vanity, not a marble — a custom vanity cannot be calculated on it. Ask the customer which MARBLE the vanity should be made from, then call fill_calculator again with that marbleId.`,
            };
          }
          return openCalculatorForFill(target.id);
        }
        const reqAny = req as any;
        const marble = reqAny.marble;
        const variant = reqAny.variant || marble?.variants?.[0] || null;
        const variantLabelText = variant
          ? `${variant.size || ''}${variant.thickness ? ` (${variant.thickness})` : ''}`.trim() || 'Standard'
          : 'Standard';
        const rate = Number(variant?.price || marble?.variants?.[0]?.price || 0);
        // Fixed-price products (Vanity / Inlay / Antique) are per piece, never per sqft.
        const perPiece =
          ['Vanity', 'Inlay', 'Antique'].includes((marble?.materialType || '').trim()) ||
          Boolean(reqAny.details?.isPerPiece);
        // The material the customer named must be the material in the calculator.
        const askedMarbleId = typeof args.marbleId === 'string' ? args.marbleId.trim() : '';
        if (askedMarbleId && reqAny.marbleId && askedMarbleId !== reqAny.marbleId) {
          const askedMarble = findMarbleById(askedMarbleId);
          if (askedMarble && !(calcType === 'vanity' && isPerPieceMarble(askedMarble))) {
            // Wrong material open — open the right marble's calculator now
            // instead of dead-ending; the model retries the fill after it opens.
            return openCalculatorForFill(askedMarble.id);
          }
          return {
            ok: false,
            error: 'WRONG_MATERIAL',
            message: `The open calculator is on ${marble?.name || 'another marble'} (${variantLabelText}, Rs. ${rate}). The customer asked for a different material — ask which marble it should be, then call fill_calculator again with that marbleId and the calculator will open on it. Never calculate with the wrong material.`,
          };
        }
        // Sides / backsplash the customer named — these go INTO the calculator, not just into words.
        const sides: string[] = Array.isArray(args.sides)
          ? args.sides.map((s: any) => String(s).toLowerCase()).filter((s: string) => ['front', 'left', 'right'].includes(s))
          : [];
        const backsplash = args.backsplash === true;
        const backsplashSides: string[] = Array.isArray(args.backsplashSides)
          ? args.backsplashSides.map((s: any) => String(s).toLowerCase()).filter((s: string) => ['back', 'left', 'right'].includes(s))
          : backsplash
            ? ['back']
            : [];
        const lengthFt = typeof args.lengthFt === 'number' ? args.lengthFt : undefined;
        const widthFt = typeof args.widthFt === 'number' ? args.widthFt : undefined;
        const areaSqFt = typeof args.areaSqFt === 'number' ? args.areaSqFt : undefined;
        const steps = typeof args.steps === 'number' ? args.steps : undefined;
        // KITCHEN LAYOUT: the shape the customer chose (straight / L-left /
        // L-right / U-shape). Only the kitchen calculator uses it.
        const validLayouts = ['straight', 'l-shape-left', 'l-shape-right', 'u-shape'];
        const layout =
          typeof args.layout === 'string' && validLayouts.includes(args.layout.trim())
            ? args.layout.trim()
            : undefined;
        const leftLengthFt = typeof args.leftLengthFt === 'number' ? args.leftLengthFt : undefined;
        const rightLengthFt = typeof args.rightLengthFt === 'number' ? args.rightLengthFt : undefined;
        const prevDetails = ((req as any).details || {}) as Record<string, any>;
        const voiceFillAt = Date.now();
        // Which fields this fill just changed — the order page flashes
        // exactly these (data-voice-field) so the customer sees which
        // button/field the told measurement went into.
        const voiceFilledFields: string[] = [];
        if (lengthFt !== undefined) voiceFilledFields.push('length');
        if (widthFt !== undefined) voiceFilledFields.push('width');
        if (areaSqFt !== undefined && lengthFt === undefined && widthFt === undefined) {
          voiceFilledFields.push('length', 'width');
        }
        if (steps !== undefined) voiceFilledFields.push('steps');
        if (sides.length > 0) voiceFilledFields.push('sides');
        if (backsplash) voiceFilledFields.push('backsplash');
        if (layout !== undefined) voiceFilledFields.push('layout');
        if (leftLengthFt !== undefined || rightLengthFt !== undefined) voiceFilledFields.push('pieces');

        // PER-PIECE VANITY GUARD: a ready-made fixed-price vanity must never be
        // multiplied by an area, and it cannot be re-sized in the calculator.
        if (calcType === 'vanity' && perPiece) {
          if ((lengthFt && lengthFt > 0) || (widthFt && widthFt > 0) || (areaSqFt && areaSqFt > 0)) {
            // The customer already named a real marble to make the vanity
            // from — open that marble's vanity calculator now instead of
            // dead-ending; the model retries the fill after it opens.
            const namedMarble = askedMarbleId ? findMarbleById(askedMarbleId) : undefined;
            if (namedMarble && !isPerPieceMarble(namedMarble)) {
              return openCalculatorForFill(namedMarble.id);
            }
            return {
              ok: false,
              error: 'PER_PIECE_NOT_SIZED',
              message: `This is a ready-made fixed-price vanity: ${marble?.name || 'Vanity'} — ${variantLabelText} — Rs. ${rate} per piece (fixed). A fixed-price vanity cannot be re-sized in the calculator and its price must never be multiplied by an area. Ask the customer which MARBLE the vanity should be made from, then call fill_calculator again with that marbleId and the calculator will open on that marble.`,
            };
          }
          const fixedTotal = Math.round(rate);
          const fr = (costsRef.current as any)?.fixingRates?.counterSillCopingStairs;
          const fixingRange = fr
            ? `Rs. ${fr.min || 150}-${fr.max || 200}/sqft`
            : 'Rs. 150-200/sqft';
          const details = {
            ...prevDetails,
            isPerPiece: true,
            quantity: 1,
            pricePerPiece: rate,
            finalSqFt: 0,
            rate: 0,
            materialCost: fixedTotal,
            grandTotal: fixedTotal,
            total: fixedTotal,
            variantLabel: variantLabelText,
            pricingUnit: 'per_piece',
          };
          updateRequirementRef.current(req.id, { details, total: fixedTotal });
          return {
            ok: true,
            calculator: calcType,
            perPiece: true,
            pricingUnit: 'per_piece',
            material: marble?.name,
            variantLabel: variantLabelText,
            fixedPricePKR: rate,
            totalPKR: fixedTotal,
            fixingLabourRangePKR: `${fixingRange} (counter/sill/stairs fixing labour, separate from the fixed price)`,
            note: 'Fixed per-piece price shown as-is — NOT multiplied by any area. Fixing labour is a separate range.',
          };
        }

        // The stored area figures: totalSqFt is the NET measured area,
        // finalSqFt is the GROSS area the client pays for (net + wastage).
        // Vanity wastage is its own setting (~20%), everything else 15%.
        // (Before this fix the fill stored the net area as finalSqFt, so
        // the spoken total, the bill and the delivery challan all missed
        // the wastage the calculators themselves charge.)
        const wastagePct =
          (calcType === 'vanity'
            ? Number((costsRef.current as any)?.vanityWastagePercentage ?? 20)
            : Number((costsRef.current as any)?.wastagePercentage || 15)) / 100;
        let netSqFt =
          areaSqFt && areaSqFt > 0
            ? areaSqFt
            : lengthFt && lengthFt > 0 && widthFt && widthFt > 0
              ? lengthFt * widthFt
              : Number(prevDetails.totalSqFt || 0);
        if (!(netSqFt > 0) && Number(prevDetails.finalSqFt || 0) > 0) {
          // Older saved details stored only the gross figure.
          netSqFt = Number(prevDetails.finalSqFt) / (1 + wastagePct);
        }
        let finalSqFt = Math.round(netSqFt * (1 + wastagePct) * 100) / 100;
        const extras =
          Number(prevDetails.sinkCost || 0) +
          Number(prevDetails.stoveCost || 0) +
          Number(prevDetails.edgeProfileCost || 0) +
          Number(prevDetails.innerCutCost || 0) +
          Number(prevDetails.skirtingPolishCost || 0) +
          (prevDetails.edgeProfilingCosts
            ? Object.values(prevDetails.edgeProfilingCosts).reduce(
                (s: number, p: any) => s + Number(p?.cost || 0),
                0
              )
            : 0);
        const details: Record<string, any> = {
          ...prevDetails,
          ...(lengthFt !== undefined ? { lengthFt } : {}),
          ...(widthFt !== undefined ? { widthFt } : {}),
          ...(areaSqFt !== undefined ? { areaSqFt } : {}),
          ...(steps !== undefined ? { steps } : {}),
          ...(sides.length > 0 ? { sides } : {}),
          ...(backsplash ? { backsplash: true, backsplashSides } : {}),
          voiceFillAt,
          voiceFilledFields,
          variantLabel: variantLabelText,
          pricingUnit: 'per_sqft',
        };
        // STAIRS: write the flight as a stair segment so the calculator's diagram
        // draws the exact size the customer gave (length = step length / stair
        // width, width = tread depth, quantity = steps). Provisional total is
        // treads only — riser/latak/edge extras are added by the stair calculator.
        if (calcType === 'stairs') {
          const prevSeg = Array.isArray(prevDetails.stairSegments)
            ? prevDetails.stairSegments.find((s: any) => s?.kind === 'steps')
            : null;
          const segLen = lengthFt ? String(Math.round(lengthFt * 12)) : prevSeg?.length || '42';
          const segWid = widthFt ? String(Math.round(widthFt * 12)) : prevSeg?.width || '12';
          const segQty = steps ? String(Math.round(steps)) : prevSeg?.quantity || '8';
          const onSide = (side: string) => sides.includes(side);
          details.stairSegments = [
            {
              id: Date.now(),
              kind: 'steps',
              length: segLen,
              width: segWid,
              quantity: segQty,
              edges: { front: true, back: false, left: onSide('left'), right: onSide('right') },
              latak: {
                front: onSide('front'),
                back: false,
                left: onSide('left'),
                right: onSide('right'),
                height: '2',
              },
              riser: {
                enabled: true,
                height: '6.125',
                length: '',
                quantity: '',
                hasSkirting: false,
                skirtingType: 'one-sided',
                skirtingLength: '',
              },
            },
          ];
          details.selectedUnit = 'inches';
          const treadSqFt = (Number(segLen) * Number(segWid) * Number(segQty)) / 144;
          const wastagePct = Number((costsRef.current as any)?.wastagePercentage || 15) / 100;
          finalSqFt = Math.round((treadSqFt * (1 + wastagePct)) * 100) / 100;
          details.totalSqFt = Math.round(treadSqFt * 100) / 100;
        }
        // KITCHEN: write the size into the pieces of the CHOSEN layout so
        // the calculator's diagram draws the exact kitchen the customer
        // asked for. The layout (straight / L-left / L-right / U-shape)
        // is stored on the requirement so the designer opens on that
        // shape; the main run goes into the top piece, the left run into
        // the left piece, the right run into the right piece — NEVER into
        // the single straight slab once another shape is chosen. The
        // depth (width) is the same on every piece of one kitchen.
        if (calcType === 'kitchen') {
          const unit = prevDetails.selectedUnit || 'inches';
          const toUnit = (ft: number) => {
            const inches = ft * 12;
            if (unit === 'feet') return Number(ft.toFixed(1)).toString();
            if (unit === 'cm') return Number((inches * 2.54).toFixed(1)).toString();
            if (unit === 'mm') return Number((inches * 25.4).toFixed(1)).toString();
            return String(Math.round(inches));
          };
          const toIn = (v: any) => {
            const n = parseFloat(String(v ?? 0)) || 0;
            if (unit === 'feet') return n * 12;
            if (unit === 'cm') return n / 2.54;
            if (unit === 'mm') return n / 25.4;
            return n;
          };
          const activeLayout = layout || prevDetails.layout || 'straight';
          details.layout = activeLayout;
          const hasLeftWing = activeLayout === 'l-shape-left' || activeLayout === 'u-shape';
          const hasRightWing = activeLayout === 'l-shape-right' || activeLayout === 'u-shape';
          const prevTop = prevDetails.topPiece || { length: '120', width: '24', cutouts: [] };
          details.topPiece = {
            ...prevTop,
            ...(lengthFt !== undefined ? { length: toUnit(lengthFt) } : {}),
            ...(widthFt !== undefined ? { width: toUnit(widthFt) } : {}),
          };
          if (hasLeftWing) {
            const prevLeft = prevDetails.leftPiece || { length: '96', width: '24', cutouts: [] };
            details.leftPiece = {
              ...prevLeft,
              ...(leftLengthFt !== undefined ? { length: toUnit(leftLengthFt) } : {}),
              ...(widthFt !== undefined ? { width: toUnit(widthFt) } : {}),
            };
          }
          if (hasRightWing) {
            const prevRight = prevDetails.rightPiece || { length: '96', width: '24', cutouts: [] };
            details.rightPiece = {
              ...prevRight,
              ...(rightLengthFt !== undefined ? { length: toUnit(rightLengthFt) } : {}),
              ...(widthFt !== undefined ? { width: toUnit(widthFt) } : {}),
            };
          }
          details.selectedUnit = unit;
          if (sides.length > 0) {
            details.selectedEdges = {
              ...(prevDetails.selectedEdges || {}),
              ...(sides.includes('front') ? { top_front: true } : {}),
              ...(sides.includes('left') ? { top_left: true } : {}),
              ...(sides.includes('right') ? { top_right: true } : {}),
            };
          }
          // AREA: recompute the net area from the pieces of the CHOSEN
          // layout (top + wings minus the corner counted twice) — the
          // same maths the kitchen designer uses — so the spoken total
          // matches the diagram. Skipped when the customer gave a total
          // area directly.
          if (areaSqFt === undefined) {
            const tL = toIn(details.topPiece.length);
            const tW = toIn(details.topPiece.width);
            let areaIn = tL * tW;
            if (hasLeftWing) {
              const lL = toIn(details.leftPiece.length);
              const lW = toIn(details.leftPiece.width);
              areaIn += lL * lW - tW * lW;
            }
            if (hasRightWing) {
              const rL = toIn(details.rightPiece.length);
              const rW = toIn(details.rightPiece.width);
              areaIn += rL * rW - tW * rW;
            }
            netSqFt = Math.round((areaIn / 144) * 100) / 100;
            finalSqFt = Math.round(netSqFt * (1 + wastagePct) * 100) / 100;
          }
        }
        // SIMPLE / FLOOR / WINDOW-SILL: write the told size in the
        // designer's OWN fields too, so it appears in the fields and the
        // diagram — not just in the total. (Vanity reads lengthFt/widthFt
        // via its voice-fill effect; kitchen writes topPiece and stairs
        // writes stairSegments in their branches above.)
        if (calcType === 'simple') {
          const unit = prevDetails.selectedUnit || 'feet';
          const toUnit = (ft: number) => {
            const inches = ft * 12;
            if (unit === 'inches') return String(Math.round(inches));
            if (unit === 'cm') return Number((inches * 2.54).toFixed(1)).toString();
            if (unit === 'mm') return Number((inches * 25.4).toFixed(1)).toString();
            return Number(ft.toFixed(1)).toString();
          };
          if (lengthFt !== undefined) details.length = toUnit(lengthFt);
          if (widthFt !== undefined) details.width = toUnit(widthFt);
          if (lengthFt !== undefined && widthFt !== undefined) {
            details.totalArea = String(Number((lengthFt * widthFt).toFixed(2)));
          }
          details.selectedUnit = unit;
        }
        if (calcType === 'floor') {
          // Floor planner rooms are in feet.
          const prevRooms = Array.isArray(prevDetails.rooms) ? [...prevDetails.rooms] : [];
          if (lengthFt !== undefined || widthFt !== undefined) {
            const first = prevRooms[0] || { id: 1, name: 'Room 1' };
            details.rooms = [
              {
                ...first,
                ...(lengthFt !== undefined ? { length: Number(lengthFt.toFixed(1)).toString() } : {}),
                ...(widthFt !== undefined ? { width: Number(widthFt.toFixed(1)).toString() } : {}),
              },
              ...prevRooms.slice(1),
            ];
          }
        }
        if (calcType === 'window-sill') {
          // Window-sill rows are in inches.
          const prevRows = Array.isArray(prevDetails.windowSillRows) ? [...prevDetails.windowSillRows] : [];
          if (lengthFt !== undefined || widthFt !== undefined) {
            const first = prevRows[0] || { id: 1 };
            details.windowSillRows = [
              {
                ...first,
                ...(lengthFt !== undefined ? { length: String(Math.round(lengthFt * 12)) } : {}),
                ...(widthFt !== undefined ? { width: String(Math.round(widthFt * 12)) } : {}),
                quantity: (first as any).quantity || 1,
              },
              ...prevRows.slice(1),
            ];
          }
        }
        const materialCost = Math.round(finalSqFt * rate);
        const total = Math.round(materialCost + extras);
        details.totalSqFt = Math.round(netSqFt * 100) / 100;
        details.finalSqFt = finalSqFt;
        details.rate = rate;
        details.materialCost = materialCost;
        details.grandTotal = total;
        details.total = total;
        updateRequirementRef.current(req.id, { details, total });
        // Keep the calculator itself on screen while the size lands: if
        // its dialog was closed (or never opened), the fill above only
        // changes hidden data and the customer sees nothing change. Ask
        // the order page to (re-)open this calculator on this marble.
        if (reqAny.marbleId) {
          requestOpenCalculatorRef.current(
            calcType as RequirementType,
            String(reqAny.marbleId)
          );
        }
        const quotationTotalPKR = requirementsRef.current.reduce(
          (sum, r) => sum + (r.id === req.id ? total : Number(r.total || 0)),
          0
        );
        // Guide character walks the customer through what was just filled
        // and presses Save in front of them, so the bill appears.
        scheduleVoiceGuideWalkthrough(calcType, {
          size:
            lengthFt !== undefined ||
            widthFt !== undefined ||
            steps !== undefined,
          edges: sides.length > 0 || !!backsplash,
        });
        return {
          ok: true,
          calculator: calcType,
          filled: {
            lengthFt,
            widthFt,
            areaSqFt,
            steps,
            netSqFt,
            finalSqFt,
            layout: calcType === 'kitchen' ? (details as any).layout : undefined,
            leftLengthFt,
            rightLengthFt,
          },
          ratePKR: rate,
          variantLabel: variantLabelText,
          pricingUnit: 'per_sqft',
          material: marble?.name,
          sidesApplied: sides,
          backsplashApplied: backsplash ? backsplashSides : [],
          totalPKR: total,
          quotationTotalPKR,
          note:
            calcType === 'stairs'
              ? 'Size drawn on the stair diagram (treads only — riser/latak/edge extras are added by the stair calculator itself).'
              : calcType === 'kitchen'
                ? `Kitchen shape is ${(details as any).layout || 'straight'} — the sizes are in that shape's own pieces on the diagram, and the running total is on screen.`
                : 'Filled into the calculator — it is open in front of the customer, the size is written in its fields and drawn on its diagram, and the running total is on screen.',
        };
      }

      if (call.name === 'place_order') {
        // PERMISSION FIRST: never bill or WhatsApp without a clear yes.
        if (args.confirmPurchase !== true) {
          return {
            ok: false,
            error: 'PERMISSION_REQUIRED',
            message:
              'The customer has NOT agreed yet. Ask for permission to make the bill first — never bill or WhatsApp without asking.',
          };
        }
        const reqs = requirementsRef.current;
        if (reqs.length === 0) {
          return {
            ok: false,
            error: 'EMPTY_QUOTATION',
            message: 'There is nothing in the quotation yet — add a product or a calculator result first.',
          };
        }
        const customerName = String(args.customerName || '').trim();
        const customerPhoneRaw = String(args.customerPhone || '').trim();
        if (!customerName || !customerPhoneRaw) {
          return {
            ok: false,
            error: 'MISSING_DETAILS',
            message: 'Customer name and phone number are needed before the bill can be made.',
          };
        }
        let cleaned = customerPhoneRaw.replace(/[^0-9]/g, '');
        if (cleaned.startsWith('0')) cleaned = '92' + cleaned.slice(1);
        else if (cleaned.length === 10 && cleaned.startsWith('3')) cleaned = '92' + cleaned;
        setCustomerInfoRef.current({ name: customerName, phone: cleaned });

        const itemsTotal = reqs.reduce((sum, r) => sum + Number(r.total || 0), 0);
        const finalTotal = itemsTotal; // delivery charges are confirmed by the shop on WhatsApp
        const firstReq = reqs[0] as any;
        const marble = firstReq?.marble || selectedMarbleRef.current || null;
        const variant = firstReq?.variant || (marble as any)?.variants?.[0] || null;
        const orderData = {
          customerName,
          marbleName: marble?.name || 'General Supplies',
          quantity: itemsTotal,
          totalPrice: finalTotal,
          status: 'Pending',
          calculationDetails: {
            marble,
            variant,
            customerInfo: { ...customerInfoRef.current, name: customerName, phone: cleaned },
            requirements: reqs,
          },
          applicationType: reqs.map((r) => r.type).join(', '),
        };
        const result = await saveOrder(orderData as any);
        const orderId = String(result?.order?.id || '');
        if (!orderId) {
          return { ok: false, error: 'SAVE_FAILED', message: 'The bill could not be saved. Please try again.' };
        }
        if (typeof window !== 'undefined') {
          try {
            const ids = JSON.parse(localStorage.getItem('myOrderIds') || '[]');
            if (!ids.includes(orderId)) {
              ids.push(orderId);
              localStorage.setItem('myOrderIds', JSON.stringify(ids));
            }
          } catch {
            // ignore
          }
        }
        const businessPhone = String(
          (config as any).businessWhatsAppNumber || '923003634052'
        );
        const itemsSummary = reqs
          .map((r) => `* ${r.name}: PKR ${Number(r.total || 0).toLocaleString()}`)
          .join('\n');
        const orderMessage = `*السلام علیکم!*\n\n*سٹون ایکسپرٹ ویب سائٹ پر ایک نیا آرڈر بُک کیا گیا ہے!*\n\n*آرڈر آئی ڈی:* ${orderId}\n*کسٹمر کا نام:* ${customerName}\n*فون نمبر:* ${customerPhoneRaw}\n*ٹوٹل رقم:* PKR ${finalTotal.toLocaleString()}\n\n*تفصیلات:*\n${itemsSummary}\n\nبراہ کرم اس آرڈر کی تصدیق فرمائیں۔ شکریہ!\n*سٹون ایکسپرٹ، جی ٹی روڈ راولپنڈی*`;
        const billMessage = `*السلام علیکم!*\n\n*کوٹیشن برائے ${customerName}*\n\n*آرڈر آئی ڈی:* ${orderId}\n\n*آئٹمز:*\n${itemsSummary}\n\n*ٹوٹل رقم:* PKR ${finalTotal.toLocaleString()}\n\nسٹون ایکسپرٹ کے ساتھ تعاون کرنے کا شکریہ!\n*سٹون ایکسپرٹ*`;
        const businessUrl = `https://wa.me/${businessPhone}?text=${encodeURIComponent(orderMessage)}`;
        const clientUrl = `https://wa.me/${cleaned}?text=${encodeURIComponent(billMessage)}`;
        setOrderBill({
          orderId,
          totalPKR: finalTotal,
          customerName,
          customerPhone: customerPhoneRaw,
          businessUrl,
          clientUrl,
        });
        return {
          ok: true,
          orderId,
          totalPKR: finalTotal,
          deliveryNote: 'Delivery charges are confirmed by the shop on WhatsApp.',
          billWhatsAppReady: true,
          note: 'Bill saved. The WhatsApp buttons are now in the chat — the customer taps to send the bill to the shop and a copy to their own number.',
        };
      }

      return { ok: false, error: 'UNKNOWN_TOOL', message: `No tool named ${call.name}.` };
    },
    [activeProductFromPath, handleServerUiAction, setLanguage]
  );

  // Maps one Gemini Live server message onto the UI (audio, transcripts,
  // interruption, turn end) and runs any function calls, answering with
  // sendToolResponse on the same session.
  const handleLiveMessage = useCallback(
    async (msg: LiveServerMessage, session: Session | null) => {
      const serverContent: any = (msg as any).serverContent;
      if (serverContent) {
        if (serverContent.interrupted) {
          stopAudioPlayback();
        }
        const inputText = serverContent.inputTranscription?.text;
        if (typeof inputText === 'string' && inputText) {
          appendTranscript('user', inputText);
        }
        const outputText = serverContent.outputTranscription?.text;
        if (typeof outputText === 'string' && outputText) {
          appendTranscript('assistant', outputText);
        }
        const parts = serverContent.modelTurn?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            const audio = part?.inlineData?.data;
            if (typeof audio === 'string' && audio) {
              playPcm24kChunk(audio);
            }
          }
        }
        if (serverContent.turnComplete) {
          if (inputAudioCtxRef.current?.state === 'suspended') {
            inputAudioCtxRef.current.resume().catch(() => {});
          }
        }
      }

      const toolCall: any = (msg as any).toolCall;
      const calls = Array.isArray(toolCall?.functionCalls) ? toolCall.functionCalls : [];
      if (calls.length > 0 && session) {
        const responses = [];
        for (const call of calls) {
          try {
            const result = await executeToolCall({
              id: call.id,
              name: String(call.name || ''),
              args: (call.args || {}) as Record<string, any>,
            });
            responses.push({ id: call.id, name: call.name, response: result });
          } catch {
            responses.push({
              id: call.id,
              name: call.name,
              response: { ok: false, error: 'TOOL_FAILED' },
            });
          }
        }
        try {
          await session.sendToolResponse({ functionResponses: responses });
        } catch {
          // session closing; nothing more to do
        }
      }
    },
    [appendTranscript, executeToolCall, playPcm24kChunk, stopAudioPlayback]
  );

  const startLiveSession = useCallback(
    async (initialTopic?: string, opts?: { background?: boolean; autoStart?: boolean }) => {
      const background = opts?.background === true;
      const autoStart = opts?.autoStart === true;

      if (status === 'connecting' || status === 'connected' || status === 'reconnecting') {
        await unlockAudioAndMic();
        setIsDrawerOpen(true);
        if (status === 'connected' && liveSessionRef.current && initialTopic) {
          appendTranscript('user', initialTopic);
          try {
            await liveSessionRef.current.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: initialTopic }] }],
            });
          } catch {
            // ignore
          }
        }
        return;
      }

      userEndedRef.current = false;
      if (!autoStart && typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('stone_expert_user_ended');
        } catch {}
      }
      setErrorMessage(null);
      setMicError(null);
      setOrderBill(null);
      setStatus('connecting');

      const gen = ++connectGenRef.current;
      connectTimedOutRef.current = false;
      if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = setTimeout(() => {
        if (connectGenRef.current !== gen || isConnectedRef.current) return;
        connectTimedOutRef.current = true;
        cleanupSession();
        setErrorMessage(
          languageRef.current === 'ur'
            ? 'لائیو وائس کنکشن میں دیر ہو رہی ہے۔ براہ کرم دوبارہ کوشش کریں۔'
            : 'Live Voice is taking too long to connect. Please try again.'
        );
        setStatus('error');
      }, 60000); // mic + token phase: cold token alone measured ~15s, budget 45s

      if (!background) {
        setIsDrawerOpen(true);
        setIsWelcomeDismissed(true);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('stone_expert_welcome_dismissed', 'true');
        }
      }

      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

        // Output at 24kHz (Gemini native PCM output); input at device native hardware rate
        // (avoids silent zeroed buffers on Chromium/Safari/Bluetooth mics) and downsampled to 16kHz.
        let outCtx: AudioContext;
        try {
          outCtx = new AudioCtxCtor({ sampleRate: 24000 });
        } catch {
          outCtx = new AudioCtxCtor();
        }
        const inCtx = new AudioCtxCtor();

        await Promise.all([
          outCtx.state === 'suspended' ? outCtx.resume().catch(() => {}) : Promise.resolve(),
          inCtx.state === 'suspended' ? inCtx.resume().catch(() => {}) : Promise.resolve(),
        ]);

        if (outCtx.state === 'suspended') {
          setNeedsAudioUnlock(true);
        } else {
          setNeedsAudioUnlock(false);
        }

        outputAudioCtxRef.current = outCtx;
        inputAudioCtxRef.current = inCtx;
        nextStartTimeRef.current = 0;

        // Start minting the ephemeral token NOW, in parallel with the
        // microphone request below, instead of waiting for the mic first.
        // A cold token endpoint measured ~14-15s (2026-12-29); running it
        // beside the mic prompt removes that wait from the critical path.
        // 45s budget: a cold App Hosting instance took 30s to mint a token
        // in production (2026-12-21). The catch guard only prevents an
        // unhandled rejection if we bail out before STEP 2; awaiting the
        // promise there still surfaces the original error and its code.
        const prefetched = prefetchedTokenRef.current;
        prefetchedTokenRef.current = null;
        const tokenPromise =
          prefetched && Date.now() - prefetched.startedAt <= 45000
            ? prefetched.promise
            : fetchLiveToken(45000);
        tokenPromise.catch(() => {});

        // STEP 1 — Microphone, fully resolved before the Live session
        // starts. This fixes the old race: a slow/denied mic used to leave
        // the session connected with no way to speak. A dead stream from a
        // previous attempt is dropped and re-requested on every retry.
        setConnectPhase('mic');
        let micStream: MediaStream | null = null;

        const staleTrack = mediaStreamRef.current?.getAudioTracks()[0];
        if (staleTrack && staleTrack.readyState !== 'live') {
          try {
            mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
          } catch {}
          mediaStreamRef.current = null;
        }

        // On automatic entry before user gesture, check permission state first so we don't stall on a silent prompt
        if (autoStart && typeof navigator !== 'undefined' && navigator.permissions?.query) {
          try {
            const perm = await (navigator.permissions as any).query({ name: 'microphone' });
            if (perm.state === 'denied') {
              setMicAvailable(false);
              setIsMuted(true);
              isMutedRef.current = true;
              setMicError(
                languageRef.current === 'ur'
                  ? 'مائیکروفون کی اجازت بند ہے۔ ایڈریس بار سے مائیک آن کریں۔'
                  : 'Microphone permission is blocked. Please allow mic access.'
              );
            }
          } catch {
            // Safari / Firefox may not support microphone permission query; proceed normally
          }
        }

        // One retry if the prompt is slow: the session never starts mic-less
        // just because the first prompt took a moment.
        for (let attempt = 0; attempt < 2 && !micStream; attempt++) {
          if (attempt > 0) await new Promise((r) => setTimeout(r, 400));
          const { stream, errorReason } = await requestMicrophoneStream(8000);
          micStream = stream;
          if (!micStream && errorReason === 'denied') break;
        }
        if (!micStream) {
          setMicAvailable(false);
          setIsMuted(true);
          isMutedRef.current = true;
          setMicError(
            languageRef.current === 'ur'
              ? 'مائیکروفون نہیں مل سکا۔ آپ لکھ کر بھی بات کر سکتے ہیں، یا مائیک آن کر کے دوبارہ کوشش کریں۔'
              : 'Microphone could not be started. You can still type, or enable the mic and retry.'
          );
        } else {
          mediaStreamRef.current = micStream;
          setMicAvailable(true);
          setMicError(null);
          setIsMuted(false);
          isMutedRef.current = false;
        }

        if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
          if (micStream) micStream.getTracks().forEach((t) => t.stop());
          return;
        }

        // STEP 2 — Ephemeral token (started in parallel with the mic
        // above) + live catalog snapshot, in parallel so the wait stays short.
        setConnectPhase('token');
        const [token, snapshot] = await Promise.all([
          tokenPromise,
          fetchLiveAppSnapshot().catch(() => null),
        ]);
        if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
          return;
        }
        if (snapshot) snapshotRef.current = snapshot;

        // STEP 3 — Direct Gemini Live connection (no relay server).
        setConnectPhase('connect');
        const qItems = requirementsRef.current.map((r) => ({
          name: r.name,
          type: r.type,
          total: Number(r.total) || 0,
        }));
        const qTotal = qItems.reduce((sum, item) => sum + item.total, 0);
        const appSnapshot: FullAppSnapshot = {
          ...(snapshotRef.current?.app ?? (await fetchLiveAppSnapshot()).app),
          quotationItems: qItems,
          quotationTotalPKR: qTotal,
          activeProduct: activeProductFromPath(),
        };
        const systemInstruction = buildLiveSystemInstruction(appSnapshot);

        // Restart the connection timer here so the 25s budget covers only
        // the Live connect itself, not the mic + snapshot phases before it.
        if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = setTimeout(() => {
          if (connectGenRef.current !== gen || isConnectedRef.current) return;
          connectTimedOutRef.current = true;
          cleanupSession();
          setErrorMessage(
            languageRef.current === 'ur'
              ? 'لائیو وائس کنکشن میں دیر ہو رہی ہے۔ براہ کرم دوبارہ کوشش کریں۔'
              : 'Live Voice is taking too long to connect. Please try again.'
          );
          setStatus('error');
        }, 25000);

        const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
        aiClientRef.current = ai;
        const session = await ai.live.connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
            tools: [{ functionDeclarations: LIVE_FUNCTION_DECLARATIONS }],
          },
          callbacks: {
            onopen: () => {
              if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
                return;
              }
              if (connectTimeoutRef.current) {
                clearTimeout(connectTimeoutRef.current);
                connectTimeoutRef.current = null;
              }
              isConnectedRef.current = true;
              setStatus('connected');
              setConnectPhase(null);

              const activeMic = mediaStreamRef.current || micStream;
              if (
                activeMic &&
                activeMic.getAudioTracks().some((t) => t.readyState === 'live') &&
                !workletNodeRef.current &&
                !processorRef.current
              ) {
                startMicStreaming(activeMic);
              } else if (inputAudioCtxRef.current?.state === 'suspended') {
                inputAudioCtxRef.current.resume().catch(() => {});
              }
            },
            onmessage: (msg: LiveServerMessage) => {
              if (gen !== connectGenRef.current) return;
              void handleLiveMessage(msg, liveSessionRef.current).catch(() => {});
            },
            onerror: (e: ErrorEvent) => {
              if (gen !== connectGenRef.current) return;
              // The WebSocket error event carries the only clue when the
              // Live handshake itself fails (bad model, dead endpoint,
              // rejected token) — it used to be discarded entirely.
              console.error('[live-voice] Live session error:', {
                message: (e as any)?.message || '',
                type: (e as any)?.type || '',
                wasConnected: isConnectedRef.current,
              });
              if (!isConnectedRef.current) {
                if (connectTimeoutRef.current) {
                  clearTimeout(connectTimeoutRef.current);
                  connectTimeoutRef.current = null;
                }
                setConnectPhase(null);
                setErrorMessage(
                  languageRef.current === 'ur'
                    ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
                    : 'Could not connect to Live Voice server. Please try again.'
                );
                setStatus('error');
              } else {
                cleanupSession({ unexpected: true });
              }
            },
            onclose: () => {
              if (gen !== connectGenRef.current) return;
              if (!userEndedRef.current && isConnectedRef.current) {
                cleanupSession({ unexpected: true });
              }
            },
          },
        });
        liveSessionRef.current = session;

        if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
          try {
            session.close();
          } catch {}
          return;
        }

        // Proper polite salam-dua greeting first, then the topic (if any).
        if (!welcomeSentRef.current) {
          welcomeSentRef.current = true;
          const greetingPrompt =
            languageRef.current === 'ur'
              ? 'آپ ابھی سٹون ایکسپرٹ کے وائس اسسٹنٹ کے طور پر نئے مہمان سے بات شروع کر رہے ہیں۔ سب سے پہلے مکمل اور شائستہ سلام دعا کریں: "السلام علیکم ورحمتہ اللہ وبرکاتہ! سٹون ایکسپرٹ میں خوش آمدید، جناب/محترمہ۔ میں آپ کی کیا مدد کر سکتی ہوں؟" پھر مہمان کے جواب کا انتظار کریں۔'
              : 'You are starting a new conversation as the Stone Expert voice assistant. Greet the visitor first with a warm, polite greeting: "Assalamu Alaikum, welcome to Stone Expert! How may I help you today?" Then wait for their reply.';
          const welcomeText = initialTopic
            ? `${greetingPrompt}\n\nThe visitor also said: "${initialTopic}" — after your greeting, help them with this.`
            : greetingPrompt;
          try {
            await session.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: welcomeText }] }],
            });
          } catch {
            // greeting send failed; the session is still usable via text
          }
        }
      } catch (err: any) {
        setConnectPhase(null);
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        const kind = err?.kind as string | undefined;
        // Log the real failure: before this, every connect failure was
        // swallowed here and only a generic "Connection Error" was shown,
        // so nobody — not even DevTools — could tell a missing server key
        // (token HTTP 500) from a dead Live endpoint or a bad model name.
        console.error('[live-voice] connect failed:', {
          kind: kind ?? 'connect',
          status: err?.status,
          message: err?.message || String(err),
        });
        // Show the failure code on screen too (not only in DevTools), so a
        // screenshot from a customer phone identifies the exact stage:
        // token/411 = old cached code, token/500 = missing server key,
        // connect/... = Live websocket rejected the session.
        const detail = ` (${kind ?? 'connect'}${err?.status ? `/${err.status}` : ''}: ${String(err?.message || err).slice(0, 80)})`;
        setErrorMessage(
          (kind === 'token' && err?.status === 500
            ? languageRef.current === 'ur'
              ? 'وائس کی سرور پر سیٹ نہیں ہے (GEMINI_API_KEY)۔ براہ کرم بعد میں دوبارہ کوشش کریں۔'
              : 'Voice key (GEMINI_API_KEY) is not set on the server. Please try again later.'
            : kind === 'token'
              ? languageRef.current === 'ur'
                ? 'وائس کی چابی (ٹوکن) نہیں مل سکی — شاید کی کا مسئلہ ہے۔ براہ کرم تھوڑی دیر بعد دوبارہ کوشش کریں۔'
                : 'Could not get a voice token (key problem). Please try again in a moment.'
            : kind === 'timeout' || kind === 'network'
              ? languageRef.current === 'ur'
                ? 'وائس سروس سے رابطہ نہ ہو سکا۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔'
                : 'Could not reach the voice service. Check your connection and try again.'
              : languageRef.current === 'ur'
                ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
                : 'Could not connect to Live Voice server. Please try again.') + detail
        );
        setStatus('error');
      }
    },
    [
      appendTranscript,
      cleanupSession,
      fetchLiveToken,
      activeProductFromPath,
      handleLiveMessage,
      startMicStreaming,
      status,
      stopAudioPlayback,
      unlockAudioAndMic,
    ]
  );

  // Auto-start Stone Expert Live Voice automatically when a client enters the app
  // (unless they explicitly ended the call during this session). Runs in the
  // BACKGROUND and stays minimised (audit defects 19 + 22): only the small
  // floating button is visible, the drawer never pops open by itself, and
  // talking/listening works while minimised — mic streaming and audio
  // playback do not depend on the drawer being open.
  useEffect(() => {
    if (isInternalPortal || autoStartedRef.current) return;
    if (typeof window === 'undefined') return;
    try {
      if (sessionStorage.getItem('stone_expert_user_ended') === 'true') {
        autoStartedRef.current = true;
        return;
      }
    } catch {}

    const timer = window.setTimeout(() => {
      if (autoStartedRef.current || userEndedRef.current) return;
      autoStartedRef.current = true;
      startLiveSession(undefined, { autoStart: true, background: true });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isInternalPortal, startLiveSession]);

  // If browser autoplay policy suspended audio/mic during auto-start, unlock seamlessly
  // on the very first user tap, click, or keypress anywhere on the page.
  useEffect(() => {
    if (!needsAudioUnlock && micAvailable) return;
    if (status !== 'connected' && status !== 'connecting') return;
    if (typeof window === 'undefined') return;

    const handleFirstGesture = () => {
      unlockAudioAndMic().catch(() => {});
    };

    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [needsAudioUnlock, micAvailable, status, unlockAudioAndMic]);

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');

    if (outputAudioCtxRef.current?.state === 'suspended') {
      outputAudioCtxRef.current.resume().catch(() => {});
    }
    if (inputAudioCtxRef.current?.state === 'suspended') {
      inputAudioCtxRef.current.resume().catch(() => {});
    }

    if (status !== 'connected' || !liveSessionRef.current) {
      startLiveSession(trimmed);
      return;
    }

    appendTranscript('user', trimmed);
    try {
      void liveSessionRef.current.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: trimmed }] }],
      });
    } catch {
      // session closed; the next send retries via startLiveSession
    }
  };

  const toggleMute = () => {
    if (!micAvailable) {
      enableMicrophone().catch(() => {});
      return;
    }
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
    if (!next && inputAudioCtxRef.current?.state === 'suspended') {
      // Unmuting is a user gesture: resume, then rebuild the capture graph
      // on the running context (a graph built while suspended never
      // delivers frames on mobile).
      inputAudioCtxRef.current
        .resume()
        .then(() => {
          if (
            inputAudioCtxRef.current?.state === 'running' &&
            mediaStreamRef.current?.getAudioTracks()[0]?.readyState === 'live'
          ) {
            startMicStreaming(mediaStreamRef.current);
          }
        })
        .catch(() => {});
    }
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
      {/* Welcome Note Prompt Card — hidden by default (audit defects 19 +
          22): only the small floating button shows on page load, so the card
          never covers page content. It renders only if the visitor had it
          open; the button below is the way in. */}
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
              onPointerDown={prefetchLiveToken}
              onMouseEnter={prefetchLiveToken}
              onTouchStart={prefetchLiveToken}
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
            onPointerDown={prefetchLiveToken}
            onMouseEnter={prefetchLiveToken}
            onTouchStart={prefetchLiveToken}
            onClick={() => {
              if (status === 'idle' || status === 'error') {
                startLiveSession();
              } else {
                setIsDrawerOpen(true);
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
            {status === 'connecting' || status === 'reconnecting' ? (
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
                : status === 'reconnecting'
                  ? isUr
                    ? 'دوبارہ جڑ رہا ہے...'
                    : 'Reconnecting...'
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
                  <div className="flex items-center gap-2 text-[11px] text-slate-300 truncate">
                    <span className="truncate">
                      {status === 'connecting'
                        ? isUr
                          ? 'کنکشن قائم ہو رہا ہے...'
                          : 'Connecting to Gemini Live...'
                        : status === 'reconnecting'
                          ? isUr
                            ? 'دوبارہ جڑ رہا ہے...'
                            : 'Reconnecting...'
                          : status === 'connected'
                            ? isModelSpeaking
                              ? isUr
                                ? 'جواب دے رہے ہیں...'
                                : 'Speaking...'
                              : isMuted || !micAvailable
                                ? isUr
                                  ? 'مائیک بند ہے (آن کریں یا لکھیں)'
                                  : 'Mic off (enable or type)'
                                : needsAudioUnlock
                                ? isUr
                                  ? 'آواز چالو کرنے کے لیے تھپتھپائیں'
                                  : 'Tap to enable voice'
                                : isUserSpeaking
                                  ? isUr
                                    ? 'آپ کی آواز سن رہے ہیں...'
                                    : 'Hearing your voice...'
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
                    </span>
                    {status === 'connected' && micAvailable && !isMuted && (
                      <span
                        className="inline-flex items-end gap-0.5 h-3 shrink-0"
                        aria-label="Live microphone level"
                      >
                        {[14, 28, 46, 68, 86].map((threshold, idx) => (
                          <span
                            key={idx}
                            className={cn(
                              'w-0.5 rounded-full transition-all duration-100',
                              micLevel >= threshold ? 'bg-emerald-400' : 'bg-white/20'
                            )}
                            style={{ height: `${4 + idx * 2}px` }}
                          />
                        ))}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {status === 'connected' && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={toggleMute}
                    className={cn(
                      'h-8 w-8 rounded-full',
                      isMuted || !micAvailable
                        ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    )}
                    title={
                      !micAvailable
                        ? isUr
                          ? 'مائیک آن کریں'
                          : 'Enable Mic'
                        : isMuted
                          ? 'Unmute Mic'
                          : 'Mute Mic'
                    }
                  >
                    {isMuted || !micAvailable ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                )}
                {(status === 'connected' || status === 'reconnecting') && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => cleanupSession({ explicitUserEnd: true })}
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
              {(needsAudioUnlock || (!micAvailable && status === 'connected')) && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-[11px] text-amber-100 space-y-2">
                  <p className="leading-relaxed">
                    {micError
                      ? micError
                      : needsAudioUnlock
                        ? isUr
                          ? 'لائیو وائس گائیڈ آن ہے! آواز سننے اور مائیک سے بات کرنے کے لیے نیچے کلک کریں۔'
                          : 'Live Voice Guide is ready! Tap below to enable speaker & microphone.'
                        : isUr
                          ? 'مائیکروفون بند ہے۔ بول کر بات کرنے کے لیے مائیک آن کریں یا نیچے لکھیں۔'
                          : 'Microphone is off. Tap below to enable mic or type your message.'}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => unlockAudioAndMic()}
                    className="w-full h-8 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-xs gap-1.5 rounded-lg cursor-pointer"
                  >
                    {needsAudioUnlock ? <Volume2 className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    <span>
                      {needsAudioUnlock
                        ? isUr
                          ? 'آواز اور مائیک چالو کریں'
                          : 'Enable Voice & Mic'
                        : isUr
                          ? 'مائیک آن کریں'
                          : 'Enable Microphone'}
                    </span>
                  </Button>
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
                      onClick={() => { setActiveProducts([]); setActiveCategory(null); }}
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
                        {prod.imageUrl && prod.imageUrl.trim() ? (
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-12 w-12 rounded-md object-cover shrink-0 border border-white/10"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-md shrink-0 border border-amber-400/30 bg-slate-900 flex items-center justify-center text-[8px] font-bold text-amber-300 text-center px-1">
                            Coming Soon
                          </div>
                        )}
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
                  {/* Full category page — every stone in the named category, not just these cards */}
                  {activeCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawerOpen(false);
                        router.push(`/?material=${encodeURIComponent(activeCategory.name)}&fullview=1#products-showcase`);
                      }}
                      className="w-full text-[11px] font-bold px-2 py-1.5 rounded bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      {isUr
                        ? `تمام ${activeCategory.total} دیکھیں — ${activeCategory.name}`
                        : `View all ${activeCategory.total} in ${activeCategory.name}`}
                    </button>
                  )}
                </div>
              )}

              {/* Interactive Material Comparison Card */}
              {activeComparison && activeComparison.items.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-slate-900/95 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-400">
                      <Scale className="h-3.5 w-3.5" />
                      <span>
                        {activeComparison.items.every((i) => i.isPerPiece)
                          ? isUr
                            ? 'قیمتوں کا موازنہ (فی پیس — فکسڈ)'
                            : 'Price Comparison (per piece — fixed)'
                          : isUr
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
                            {item.origin} • {item.materialType} • {item.variantLabel} •{' '}
                            {item.isPerPiece
                              ? `Rs. ${item.ratePerSqFt}/pc (fixed)`
                              : `Rs. ${item.ratePerSqFt}/sqft`}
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

              {/* Bill made by the assistant (place_order) — two WhatsApp buttons.
                  The customer taps to send (a real user gesture, so wa.me opens).
                  Payment details are NOT shown here: the app has no JazzCash /
                  Easypaisa / bank details saved yet, so the shop shares them on
                  WhatsApp after the order — nothing is invented. */}
              {orderBill && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {isUr ? `آپ کا بل تیار ہے — ${orderBill.orderId}` : `Your bill is ready — ${orderBill.orderId}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOrderBill(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-xs text-slate-200 leading-relaxed">
                    <span className="font-bold text-white">{orderBill.customerName}</span>
                    {' • '}
                    <span className="font-extrabold text-emerald-400">
                      PKR {orderBill.totalPKR.toLocaleString()}
                    </span>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {isUr
                        ? 'ادائیگی کی تفصیل (جیز کیش / ایزی پیسہ / بینک) دکان واٹس ایپ پر بھیجے گی۔'
                        : 'Payment details (JazzCash / Easypaisa / bank) will be shared by the shop on WhatsApp.'}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={orderBill.businessUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-1.5 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{isUr ? 'دکان کو واٹس ایپ کریں' : 'WhatsApp the Shop'}</span>
                    </a>
                    <a
                      href={orderBill.clientUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-1.5 h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-amber-200 text-xs font-extrabold cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{isUr ? 'اپنے نمبر پر بل لیں' : 'Bill to My Number'}</span>
                    </a>
                  </div>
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
                            void liveSessionRef.current.sendClientContent({
                              turns: [{ role: 'user', parts: [{ text: q.msg }] }],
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
