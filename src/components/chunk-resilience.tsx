'use client';

import React, { useEffect } from 'react';

const RELOAD_GUARD_KEY = 'stone_expert_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 20_000;

export function isChunkLoadFailure(error: unknown): boolean {
  if (!error) return false;
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as any).name) : '';
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as any).message)
      : String(error);
  return (
    name === 'ChunkLoadError' ||
    message.includes('ChunkLoadError') ||
    message.includes('Loading chunk') ||
    message.includes('Failed to fetch dynamically imported module') ||
    (name === 'SyntaxError' && message.includes("Unexpected token '<'")) ||
    message.includes("Unexpected token '<'")
  );
}

export async function retryDynamicImport<T>(
  loader: () => Promise<T>,
  retries: number = 2,
  delayMs: number = 450
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await loader();
    } catch (err) {
      lastError = err;
      if (attempt < retries && isChunkLoadFailure(err)) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function attemptSingleChunkReload() {
  if (typeof window === 'undefined') return;
  try {
    const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (now - lastReload < RELOAD_COOLDOWN_MS) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  constructor(props: ChunkErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    if (isChunkLoadFailure(error)) {
      attemptSingleChunkReload();
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

export function ChunkRecoveryListener() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleWindowError = (event: ErrorEvent) => {
      const target = event.target as HTMLElement | null;
      const isNextChunkScript =
        target &&
        target.tagName === 'SCRIPT' &&
        ((target as HTMLScriptElement).src || '').includes('/_next/static/chunks/');

      if (isNextChunkScript || isChunkLoadFailure(event.error || event.message)) {
        attemptSingleChunkReload();
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadFailure(event.reason)) {
        attemptSingleChunkReload();
      }
    };

    window.addEventListener('error', handleWindowError, true);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleWindowError, true);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  return null;
}
