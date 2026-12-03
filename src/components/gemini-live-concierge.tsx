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
  const [activeAppInfo, setActiveAppInfo] = useState<ActiveAppInfoState | null>(null);
  const [lastNavLabel, setLastNavLabel] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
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
  const keepaliveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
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

  const pathnameRef = useRef(pathname);
  const languageRef = useRef(language);
  const reqCountRef = useRef(requirements.length);
  const requirementsRef = useRef(requirements);

  useEffect(() => {
    transcriptsRef.current = transcripts;
  }, [transcripts]);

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

  // Keep the live server's route & quotation context fresh whenever the user navigates.
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const qItems = requirements.map((r) => ({
        name: r.name,
        type: r.type,
        total: Number(r.total) || 0,
      }));
      ws.send(
        JSON.stringify({
          type: 'page_context',
          currentPath: pathname,
          quotationCount: requirements.length,
          quotationItems: qItems,
          quotationTotalPKR: qItems.reduce((sum, item) => sum + item.total, 0),
        })
      );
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

      if (keepaliveTimerRef.current) {
        clearInterval(keepaliveTimerRef.current);
        keepaliveTimerRef.current = null;
      }

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      reconnectAttemptsRef.current = 0;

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

      if (wsRef.current) {
        const oldWs = wsRef.current;
        wsRef.current = null;
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onerror = null;
        oldWs.onclose = null;
        try {
          oldWs.close();
        } catch {
          // ignore
        }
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

  // Stream the microphone to the server-side /api/live-ws proxy at 16kHz PCM.
  // Uses the device's native hardware AudioContext sample rate and downsamples cleanly to 16kHz,
  // preferring AudioWorkletNode with a ScriptProcessorNode fallback so Chromium/Safari/mobile mics never go silent.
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
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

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
        ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
      } catch {
        // socket reconnecting; handler takes care of it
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
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state === 'suspended') {
      inputAudioCtxRef.current.resume().catch(() => {});
    }
    const existingTrack = mediaStreamRef.current?.getAudioTracks()[0];
    if (!existingTrack || existingTrack.readyState !== 'live') {
      await enableMicrophone();
    }
  }, [enableMicrophone, flushPendingAudioChunks]);

  const startLiveSession = useCallback(
    async (initialTopic?: string, opts?: { background?: boolean; autoStart?: boolean }) => {
      const background = opts?.background === true;
      const autoStart = opts?.autoStart === true;

      if (status === 'connecting' || status === 'connected' || status === 'reconnecting') {
        await unlockAudioAndMic();
        setIsDrawerOpen(true);
        if (status === 'connected' && wsRef.current?.readyState === WebSocket.OPEN && initialTopic) {
          try {
            wsRef.current.send(JSON.stringify({ type: 'text', text: initialTopic }));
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
      reconnectAttemptsRef.current = 0;
      setErrorMessage(null);
      setMicError(null);
      setStatus('connecting');

      const gen = ++connectGenRef.current;
      connectTimedOutRef.current = false;
      if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = setTimeout(() => {
        if (connectGenRef.current !== gen || isConnectedRef.current) return;
        connectTimedOutRef.current = true;
        if (wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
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

        setConnectPhase('mic');
        let micStream: MediaStream | null = null;
        let shouldAttemptMic = true;

        // On automatic entry before user gesture, check permission state first so we don't stall on a silent prompt
        if (autoStart && typeof navigator !== 'undefined' && navigator.permissions?.query) {
          try {
            const perm = await (navigator.permissions as any).query({ name: 'microphone' });
            if (perm.state === 'denied') {
              shouldAttemptMic = false;
            }
          } catch {
            // Safari / Firefox may not support microphone permission query; proceed normally
          }
        }

        if (shouldAttemptMic) {
          const { stream, errorReason } = await requestMicrophoneStream(autoStart ? 3500 : 8000);
          micStream = stream;
          if (!micStream) {
            setMicAvailable(false);
            setIsMuted(true);
            isMutedRef.current = true;
            if (errorReason === 'denied') {
              setMicError(
                languageRef.current === 'ur'
                  ? 'مائیکروفون کی اجازت بند ہے۔ ایڈریس بار سے مائیک آن کریں۔'
                  : 'Microphone permission is blocked. Please allow mic access.'
              );
            }
            if (autoStart) {
              setNeedsAudioUnlock(true);
            }
          } else {
            mediaStreamRef.current = micStream;
            setMicAvailable(true);
            setMicError(null);
            setIsMuted(false);
            isMutedRef.current = false;
          }
        } else {
          setMicAvailable(false);
          setIsMuted(true);
          isMutedRef.current = true;
        }

        if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
          if (micStream) micStream.getTracks().forEach((t) => t.stop());
          return;
        }

        setConnectPhase('connect');

        const openSocket = (isReconnect: boolean) => {
          if (userEndedRef.current || gen !== connectGenRef.current || connectTimedOutRef.current) {
            return;
          }
          if (wsRef.current) {
            const stale = wsRef.current;
            stale.onopen = null;
            stale.onmessage = null;
            stale.onerror = null;
            stale.onclose = null;
            try {
              stale.close();
            } catch {
              // ignore
            }
            wsRef.current = null;
          }

          const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const ws = new WebSocket(`${wsProto}//${window.location.host}/api/live-ws`);
          wsRef.current = ws;

          const attemptSeamlessReconnect = () => {
            if (userEndedRef.current || gen !== connectGenRef.current) return;
            if (reconnectAttemptsRef.current < 3) {
              reconnectAttemptsRef.current += 1;
              isConnectedRef.current = false;
              setStatus('reconnecting');
              if (keepaliveTimerRef.current) {
                clearInterval(keepaliveTimerRef.current);
                keepaliveTimerRef.current = null;
              }
              if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
              reconnectTimerRef.current = setTimeout(() => {
                openSocket(true);
              }, 700 * reconnectAttemptsRef.current);
            } else {
              cleanupSession({ unexpected: true });
            }
          };

          ws.onopen = () => {
            if (gen !== connectGenRef.current || connectTimedOutRef.current || userEndedRef.current) {
              ws.close();
              return;
            }
          };

          ws.onmessage = (event) => {
            if (wsRef.current !== ws) return;
            try {
              const msg = JSON.parse(String(event.data));
              if (msg.type === 'pong') return;

              if (msg.type === 'reconnecting') {
                setStatus('reconnecting');
                return;
              }

              if (msg.type === 'reconnected') {
                isConnectedRef.current = true;
                reconnectAttemptsRef.current = 0;
                setStatus('connected');
                if (inputAudioCtxRef.current?.state === 'suspended') {
                  inputAudioCtxRef.current.resume().catch(() => {});
                }
                return;
              }

              if (msg.type === 'ready') {
                if (connectTimeoutRef.current) {
                  clearTimeout(connectTimeoutRef.current);
                  connectTimeoutRef.current = null;
                }
                isConnectedRef.current = true;
                reconnectAttemptsRef.current = 0;
                setStatus('connected');
                setConnectPhase(null);

                const qItems = requirementsRef.current.map((r) => ({
                  name: r.name,
                  type: r.type,
                  total: Number(r.total) || 0,
                }));
                const qTotal = qItems.reduce((sum, item) => sum + item.total, 0);

                welcomeSentRef.current = true;
                ws.send(
                  JSON.stringify({
                    type: 'init',
                    isReconnect,
                    currentPath: pathnameRef.current,
                    language: languageRef.current,
                    quotationCount: reqCountRef.current,
                    quotationItems: qItems,
                    quotationTotalPKR: qTotal,
                    initialTopic: isReconnect ? '' : initialTopic || '',
                    recentTranscripts: isReconnect
                      ? transcriptsRef.current
                          .filter((t) => t.role === 'user' || t.role === 'assistant')
                          .slice(-6)
                          .map((t) => ({ role: t.role, text: t.text }))
                      : [],
                  })
                );

                const activeMic = mediaStreamRef.current || micStream;
                if (
                  activeMic &&
                  activeMic.getAudioTracks().some((t) => t.readyState === 'live') &&
                  (!workletNodeRef.current && !processorRef.current)
                ) {
                  startMicStreaming(activeMic);
                } else if (inputAudioCtxRef.current?.state === 'suspended') {
                  inputAudioCtxRef.current.resume().catch(() => {});
                }

                // Keep WebSocket alive across Cloud Run / proxy idle limits
                if (keepaliveTimerRef.current) clearInterval(keepaliveTimerRef.current);
                keepaliveTimerRef.current = setInterval(() => {
                  if (ws.readyState === WebSocket.OPEN) {
                    try {
                      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
                    } catch {
                      // ignore
                    }
                  }
                }, 15000);
              } else if (msg.type === 'audio' && typeof msg.audio === 'string') {
                playPcm24kChunk(msg.audio);
              } else if (msg.type === 'turnComplete') {
                if (inputAudioCtxRef.current?.state === 'suspended') {
                  inputAudioCtxRef.current.resume().catch(() => {});
                }
              } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
                appendTranscript('user', msg.text);
              } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
                appendTranscript('assistant', msg.text);
              } else if (msg.type === 'interrupted') {
                stopAudioPlayback();
              } else if (msg.type === 'ui_action') {
                handleServerUiAction(msg);
              } else if (msg.type === 'error') {
                if (connectTimeoutRef.current) {
                  clearTimeout(connectTimeoutRef.current);
                  connectTimeoutRef.current = null;
                }
                setConnectPhase(null);
                setErrorMessage(
                  msg.message ||
                    (languageRef.current === 'ur'
                      ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
                      : 'Could not connect to Live Voice server. Please try again.')
                );
                setStatus('error');
              } else if (msg.type === 'closed') {
                if (!userEndedRef.current) {
                  attemptSeamlessReconnect();
                } else {
                  cleanupSession();
                }
              }
            } catch {
              // ignore malformed frame
            }
          };

          ws.onerror = () => {
            if (wsRef.current !== ws) return;
            if (!isConnectedRef.current && !isReconnect) {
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
            }
          };

          ws.onclose = () => {
            if (wsRef.current !== ws) return;
            if (!userEndedRef.current && (isConnectedRef.current || isReconnect)) {
              attemptSeamlessReconnect();
            } else if (userEndedRef.current) {
              cleanupSession();
            }
          };
        };

        openSocket(false);
      } catch {
        setConnectPhase(null);
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        setErrorMessage(
          languageRef.current === 'ur'
            ? 'لائیو وائس کنکشن قائم نہ ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
            : 'Could not connect to Live Voice server. Please try again.'
        );
        setStatus('error');
      }
    },
    [
      appendTranscript,
      cleanupSession,
      handleServerUiAction,
      playPcm24kChunk,
      startMicStreaming,
      status,
      stopAudioPlayback,
      unlockAudioAndMic,
    ]
  );

  // Auto-start Stone Expert Live Voice automatically when a client enters the app
  // (unless they explicitly ended the call during this session).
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
      startLiveSession(undefined, { autoStart: true });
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

    if (status !== 'connected' || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      startLiveSession(trimmed);
      return;
    }

    appendTranscript('user', trimmed);
    try {
      wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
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
      inputAudioCtxRef.current.resume().catch(() => {});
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
                        if (
                          status === 'connected' &&
                          wsRef.current &&
                          wsRef.current.readyState === WebSocket.OPEN
                        ) {
                          appendTranscript('user', q.msg);
                          try {
                            wsRef.current.send(JSON.stringify({ type: 'text', text: q.msg }));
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
