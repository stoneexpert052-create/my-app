'use client';

import React from 'react';
import { CuttingOptimizerPro } from '@/components/cutting-optimizer-pro';

// Re-exported so existing mount points keep importing their types from one place.
export type {
  StockSlabConfig,
  CutPartInput,
  OptimizationSummary,
  UnitType,
} from '@/components/cutting-optimizer-pro';

/**
 * Cutting Optimizer — 3-step wizard entry point (2026-12-01).
 *
 * Step 1: slab & sizes (+ cut pieces) — empty fields, no demo data.
 * Step 2: cutting layout (floor planner is an optional button here, never first).
 * Step 3: bill — one grand total, standalone "Make a bill" view.
 *
 * This is a thin wrapper: all calculation logic, prices and formulas live in
 * CuttingOptimizerPro and are unchanged. It only turns on `wizardMode` and
 * passes every prop through untouched.
 */
export function CuttingOptimizerWizard(props: React.ComponentProps<typeof CuttingOptimizerPro>) {
  return <CuttingOptimizerPro {...props} wizardMode />;
}

export default CuttingOptimizerWizard;
