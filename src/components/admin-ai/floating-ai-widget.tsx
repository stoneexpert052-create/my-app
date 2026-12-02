'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Sparkles,
  X,
  Mic,
  MicOff,
  FileSpreadsheet,
  BellRing,
  Loader2,
  Minimize2,
  Maximize2,
  PhoneOff,
  Volume2,
  LayoutDashboard,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AdminAiErrorBoundary } from './error-boundary';
import type {
  AdminLiveSupervisorStatus,
  AdminLiveSupervisorControls,
} from './admin-live-supervisor';

const AdminAiChatInterface = dynamic(
  () => import('./chat-interface').then((m) => m.AdminAiChatInterface),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[420px] bg-background text-muted-foreground gap-2 text-xs">
        <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
        <span>AI اسسٹنٹ لوڈ ہو رہا ہے...</span>
      </div>
    ),
  }
);

const AdminLiveSupervisor = dynamic(
  () => import('./admin-live-supervisor').then((m) => m.AdminLiveSupervisor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[420px] bg-slate-950 text-slate-300 gap-2 text-xs">
        <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
        <span>لائیو سپروائزر لوڈ ہو رہا ہے...</span>
      </div>
    ),
  }
);

interface FloatingAdminAiWidgetProps {
  hideFloatingButton?: boolean;
  defaultFocusTarget?: 'sale-ribbon' | null;
  globalMode?: boolean;
  initialEvent?: 'sale-ribbon' | 'scanner' | 'live' | 'minimized' | null;
}

export function FloatingAdminAiWidget({
  hideFloatingButton = false,
  defaultFocusTarget = null,
  globalMode = false,
  initialEvent = null,
}: FloatingAdminAiWidgetProps) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const isDashboardRoute = pathname.startsWith('/dashboard');
  const isDedicatedAiPage = pathname.startsWith('/dashboard/ai-assistant');
  const isStorefrontBannerCustomizer = defaultFocusTarget === 'sale-ribbon';

  // hasMountedSession keeps AdminLiveSupervisor alive even when minimized so live voice never disconnects
  const [hasMountedSession, setHasMountedSession] = useState(Boolean(initialEvent));
  const [isOpen, setIsOpen] = useState(Boolean(initialEvent));
  const [isMinimized, setIsMinimized] = useState(initialEvent === 'minimized');
  const [focusTarget, setFocusTarget] = useState<'sale-ribbon' | null>(
    initialEvent === 'sale-ribbon' ? 'sale-ribbon' : defaultFocusTarget
  );
  const [activeTab, setActiveTab] = useState<'live' | 'chat'>(
    isStorefrontBannerCustomizer || initialEvent === 'sale-ribbon' || initialEvent === 'scanner'
      ? 'chat'
      : 'live'
  );
  const [newOrderBadge, setNewOrderBadge] = useState(0);
  const [liveState, setLiveState] = useState<AdminLiveSupervisorStatus>({
    status: 'idle',
    isMuted: false,
    isModelSpeaking: false,
    lastNavLabel: null,
  });

  const liveControlRef = useRef<AdminLiveSupervisorControls | null>(null);
  const isVoiceActive = liveState.status === 'connected' || liveState.status === 'connecting';

  const handleMinimize = useCallback(() => {
    setHasMountedSession(true);
    setIsOpen(true);
    setIsMinimized(true);
  }, []);

  const handleMaximize = useCallback(() => {
    setHasMountedSession(true);
    setIsOpen(true);
    setIsMinimized(false);
    setNewOrderBadge(0);
  }, []);

  const handleToggleMinimize = useCallback(() => {
    setHasMountedSession(true);
    setIsOpen(true);
    setIsMinimized((prev) => !prev);
  }, []);

  const handleCloseCompletely = useCallback(() => {
    if (isVoiceActive) {
      liveControlRef.current?.stopSession();
    }
    setIsOpen(false);
    setIsMinimized(false);
    setHasMountedSession(false);
  }, [isVoiceActive]);

  // Lightweight local order notification listener
  useEffect(() => {
    if (isStorefrontBannerCustomizer || (isOpen && !isMinimized) || isDedicatedAiPage) return;

    const onLocalOrder = () => {
      setNewOrderBadge((c) => c + 1);
    };
    window.addEventListener('orders_updated', onLocalOrder);
    return () => {
      window.removeEventListener('orders_updated', onLocalOrder);
    };
  }, [isOpen, isMinimized, isStorefrontBannerCustomizer, isDedicatedAiPage]);

  useEffect(() => {
    const handleOpenScanner = () => {
      setFocusTarget(null);
      setActiveTab('chat');
      setHasMountedSession(true);
      setIsOpen(true);
      setIsMinimized(false);
    };
    const handleOpenSaleRibbon = () => {
      setFocusTarget('sale-ribbon');
      setActiveTab('chat');
      setHasMountedSession(true);
      setIsOpen(true);
      setIsMinimized(false);
    };
    const handleOpenLiveSupervisor = () => {
      setFocusTarget(null);
      setActiveTab('live');
      setNewOrderBadge(0);
      setHasMountedSession(true);
      setIsOpen(true);
      setIsMinimized(false);
    };
    const handleOpenMinimized = () => {
      setFocusTarget(null);
      setActiveTab('live');
      setHasMountedSession(true);
      setIsOpen(true);
      setIsMinimized(true);
    };
    window.addEventListener('open-admin-ai-scanner', handleOpenScanner);
    window.addEventListener('open-admin-ai-sale-ribbon', handleOpenSaleRibbon);
    window.addEventListener('open-admin-live-supervisor', handleOpenLiveSupervisor);
    window.addEventListener('open-admin-live-supervisor-minimized', handleOpenMinimized);
    return () => {
      window.removeEventListener('open-admin-ai-scanner', handleOpenScanner);
      window.removeEventListener('open-admin-ai-sale-ribbon', handleOpenSaleRibbon);
      window.removeEventListener('open-admin-live-supervisor', handleOpenLiveSupervisor);
      window.removeEventListener('open-admin-live-supervisor-minimized', handleOpenMinimized);
    };
  }, []);

  // In globalMode, only render on /dashboard/* OR while an admin Live Supervisor session is open/active
  if (globalMode && !isDashboardRoute && !hasMountedSession && !isOpen) {
    return null;
  }

  if (isDedicatedAiPage && !isStorefrontBannerCustomizer) {
    return null;
  }

  return (
    <>
      {/* Minimized Live Floating Mini-Bar (keeps Admin Panel / App Page 100% unobstructed while voice stays live!) */}
      {isOpen && isMinimized && !isStorefrontBannerCustomizer && (
        <div
          className="fixed bottom-5 right-4 sm:right-6 z-50 flex items-center gap-1.5 rounded-full bg-slate-950/95 text-white border-2 border-amber-400/70 shadow-2xl shadow-amber-500/20 px-2.5 py-1.5 backdrop-blur-md"
          dir="rtl"
        >
          <button
            type="button"
            onClick={handleMaximize}
            className="flex items-center gap-2 pr-1 pl-2 py-0.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            title="پاپ اپ دوبارہ بڑا کریں"
          >
            <span
              className={cn(
                'h-7 w-7 rounded-full flex items-center justify-center shrink-0',
                liveState.status === 'connected'
                  ? liveState.isModelSpeaking
                    ? 'bg-amber-400 text-slate-950 animate-pulse'
                    : 'bg-emerald-500 text-slate-950'
                  : liveState.status === 'connecting'
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'bg-amber-500/20 text-amber-400'
              )}
            >
              {liveState.status === 'connecting' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : liveState.status === 'connected' ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
            </span>
            <div className="text-right leading-tight max-w-[165px]">
              <div className="text-[11px] font-black text-amber-300 truncate">
                {liveState.status === 'connected'
                  ? liveState.isModelSpeaking
                    ? 'سپروائزر بول رہا ہے...'
                    : 'لائیو سپروائزر آن'
                  : 'ایڈمن سپروائزر (منیمائزڈ)'}
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                {liveState.lastNavLabel || (isDashboardRoute ? 'ایڈمن پینل لائیو' : pathname)}
              </div>
            </div>
          </button>

          {!isDashboardRoute && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => router.push('/dashboard')}
              className="h-7 px-2 rounded-full bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 text-[10px] font-extrabold gap-1 cursor-pointer"
              title="ایڈمن پینل پر واپس جائیں"
            >
              <LayoutDashboard className="h-3 w-3" />
              <span className="hidden sm:inline">ایڈمن پینل</span>
            </Button>
          )}

          {liveState.status === 'connected' && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => liveControlRef.current?.toggleMute()}
              className={cn(
                'h-7 w-7 rounded-full cursor-pointer',
                liveState.isMuted
                  ? 'bg-rose-500/25 text-rose-300 hover:bg-rose-500/40'
                  : 'bg-white/10 text-white hover:bg-white/20'
              )}
              title={liveState.isMuted ? 'مائیک آن کریں' : 'مائیک میوٹ کریں'}
            >
              {liveState.isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </Button>
          )}

          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={handleMaximize}
            className="h-7 w-7 rounded-full bg-white/10 hover:bg-amber-500 hover:text-slate-950 text-white cursor-pointer"
            title="پاپ اپ کھولیں"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={handleCloseCompletely}
            className="h-7 w-7 rounded-full bg-rose-600/80 hover:bg-rose-600 text-white cursor-pointer"
            title={isVoiceActive ? 'کال بند کریں' : 'بند کریں'}
          >
            {isVoiceActive ? <PhoneOff className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
          </Button>
        </div>
      )}

      {/* Standard Floating Trigger Button (shown when drawer is closed OR open & expanded) */}
      {(!hideFloatingButton || (isOpen && !isMinimized)) && !(isOpen && isMinimized) && (
        <div className="fixed bottom-6 right-6 z-50">
          <Button
            type="button"
            onClick={() => {
              if (isOpen && !isMinimized) {
                // If live voice is running, minimize instead of abruptly hanging up!
                if (isVoiceActive) {
                  setIsMinimized(true);
                } else {
                  setIsOpen(false);
                }
              } else {
                setHasMountedSession(true);
                setIsOpen(true);
                setIsMinimized(false);
                setNewOrderBadge(0);
              }
            }}
            className={cn(
              'relative h-11 px-4 rounded-full shadow-2xl transition-all duration-300 gap-2 border-2 cursor-pointer',
              isOpen && !isMinimized
                ? 'bg-muted text-foreground border-border hover:bg-muted/80'
                : 'bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 hover:from-amber-700 hover:to-amber-600 text-slate-950 font-black border-amber-300 shadow-amber-500/30 hover:scale-105'
            )}
            title="Open AI Operations Supervisor"
          >
            {isOpen && !isMinimized ? (
              <>
                {isVoiceActive ? <Minimize2 className="h-4 w-4" /> : <X className="h-4 w-4" />}
                <span className="text-xs font-bold">
                  {isVoiceActive ? 'منیمائز کریں' : 'بند کریں'}
                </span>
              </>
            ) : (
              <>
                {newOrderBadge > 0 ? (
                  <BellRing className="h-4 w-4 animate-bounce text-slate-950" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span className="text-xs font-black tracking-wide">
                  {isStorefrontBannerCustomizer ? 'StoneBot AI ایڈمن' : 'لائیو ایڈمن سپروائزر'}
                </span>
                {newOrderBadge > 0 && (
                  <span className="ml-1 inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-black tabular-nums">
                    {newOrderBadge}
                  </span>
                )}
              </>
            )}
          </Button>
        </div>
      )}

      {/* Persistent Drawer Container (kept mounted when minimized so Live Voice WebSocket stays connected!) */}
      {hasMountedSession && (
        <div
          className={cn(
            'fixed bottom-20 right-4 sm:right-6 z-50 w-[95vw] sm:w-[470px] max-w-[500px] shadow-2xl rounded-2xl overflow-hidden border border-amber-500/35 bg-background transition-all duration-200',
            isOpen && !isMinimized
              ? 'opacity-100 scale-100 pointer-events-auto'
              : 'hidden pointer-events-none'
          )}
        >
          {!isStorefrontBannerCustomizer && (
            <div
              className="flex items-center gap-1 p-1.5 bg-slate-950 border-b border-white/10"
              dir="rtl"
            >
              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-extrabold transition-colors cursor-pointer',
                  activeTab === 'live'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10'
                )}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>لائیو نگران (وائس و آرڈرز)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-extrabold transition-colors cursor-pointer',
                  activeTab === 'chat'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10'
                )}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>ریٹ لسٹ OCR و چیٹ</span>
              </button>
              <button
                type="button"
                onClick={handleMinimize}
                className="flex items-center justify-center h-8 w-8 rounded-lg text-slate-300 hover:text-amber-300 hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                title="پاپ اپ منیمائز کریں (لائیو اسکرین دیکھیں)"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          )}

          <AdminAiErrorBoundary fallbackTitle="ایڈمن AI پینل لوڈ کرنے میں مسئلہ آیا">
            {activeTab === 'live' && !isStorefrontBannerCustomizer ? (
              <AdminLiveSupervisor
                compact={true}
                onMinimize={handleMinimize}
                onMaximize={handleMaximize}
                onToggleMinimize={handleToggleMinimize}
                onLiveStateChange={setLiveState}
                controlRef={liveControlRef}
                onNewOrderAlertCountChange={(cnt) => {
                  if (!isOpen || isMinimized) setNewOrderBadge(cnt);
                }}
              />
            ) : (
              <AdminAiChatInterface
                key={focusTarget || 'default'}
                compact={true}
                focusTarget={focusTarget}
              />
            )}
          </AdminAiErrorBoundary>
        </div>
      )}
    </>
  );
}
