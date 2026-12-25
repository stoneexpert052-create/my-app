export type UnitType = 'in' | 'ft' | 'mm' | 'cm';

export type OptimizationStrategy =
  | 'auto'
  | 'balanced'
  | 'guillotine_long'
  | 'guillotine_short'
  | 'vein_lock';

export type EdgeProfileType =
  | 'none'
  | 'flat_polish'
  | 'half_bullnose'
  | 'full_bullnose'
  | 'chamfer'
  | 'molding'
  | 'latak';

export interface EdgeFinishes {
  top: EdgeProfileType;
  right: EdgeProfileType;
  bottom: EdgeProfileType;
  left: EdgeProfileType;
}

export interface DefectZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  /** undefined or 0 = applies to all slabs; 1..N = specific slab index */
  slabIndex?: number;
}

export interface CutStep {
  stepNumber: number;
  axis: 'vertical' | 'horizontal';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthInUnit: number;
  lengthFt: number;
  note: string;
}

export interface StockTexturePreset {
  id: string;
  labelUr: string;
  labelEn: string;
  imageUrl: string;
  defaultRatePerSqFt: number;
  edgeColor: string;
  edgeHighlight: string;
  baseColor: string;
  category: 'Marble' | 'Granite';
}

export interface StockSlabConfig {
  materialName: string;
  lotId: string;
  length: number;
  width: number;
  quantity: number;
  kerf: number;
  edgeTrim: number;
  minOffcutLength: number;
  minOffcutWidth: number;
  ratePerSqFt: number;
  slabThicknessMm?: number;
}

export interface CutPartInput {
  id: string;
  label: string;
  length: number;
  width: number;
  quantity: number;
  allowRotation: boolean;
  isBookmatchedPair?: boolean;
  installZone?: 'floor' | 'wall' | 'stairs' | 'counter';
  priority: 'high' | 'normal';
  color: string;
  edgeFinishes?: EdgeFinishes;
  notes?: string;
}

export interface PlacedPiece {
  instanceId: string;
  pieceCode: string;
  globalPieceNumber: number;
  partId: string;
  pieceIndex: number;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  originalLength: number;
  originalWidth: number;
  rotated: boolean;
  isMirroredBookmatch?: boolean;
  bookmatchTag?: string;
  color: string;
  slabIndex: number;
  edgeFinishes?: EdgeFinishes;
  notes?: string;
}

export interface FreeRect {
  x: number;
  y: number;
  width: number;
  height: number;
  isUsableOffcut: boolean;
}

export interface OptimizedSlabResult {
  slabIndex: number;
  slabLength: number;
  slabWidth: number;
  usableX: number;
  usableY: number;
  usableLength: number;
  usableWidth: number;
  kerf: number;
  edgeTrim: number;
  placedPieces: PlacedPiece[];
  freeRects: FreeRect[];
  defectZones?: DefectZone[];
  cutSteps?: CutStep[];
  totalCutRft?: number;
  totalPolishRft?: number;
  totalSlabAreaSqFt: number;
  usedAreaSqFt: number;
  usableOffcutAreaSqFt: number;
  scrapWasteAreaSqFt: number;
  yieldPercent: number;
  wastePercent: number;
}

export interface OptimizationSummary {
  slabs: OptimizedSlabResult[];
  unplacedPieces: {
    partId: string;
    label: string;
    length: number;
    width: number;
    reason: string;
  }[];
  totalSlabsUsed: number;
  totalSlabsAvailable: number;
  extraSlabsNeeded: number;
  totalPiecesRequested: number;
  totalPiecesPlaced: number;
  totalSlabAreaSqFt: number;
  totalUsedAreaSqFt: number;
  totalUsableOffcutAreaSqFt: number;
  totalScrapWasteAreaSqFt: number;
  overallYieldPercent: number;
  overallWastePercent: number;
  estimatedTotalSlabCostPKR: number;
  estimatedNetUsedCostPKR: number;
  estimatedWasteCostPKR: number;
  totalCutRft?: number;
  totalPolishRft?: number;
  estimatedPolishCostPKR?: number;
  strategyUsed?: Exclude<OptimizationStrategy, 'auto'>;
}

export interface UploadedSlabPhoto {
  id: string;
  label: string;
  dataUrl: string;
  source: 'upload' | 'catalog' | 'preset';
  edgeColor?: string;
}

export interface BillRow {
  id: string;
  description: string;
  dimensions: string;
  quantity: number;
  areaSqFt: number;
  ratePerSqFt: number;
  rowAdjustment: number; // positive or negative manual adjustment on this row
  source: 'optimizer' | 'calculator' | 'manual';
}

export interface BillAdjustments {
  discountType: 'pkr' | 'percent';
  discountValue: number;
  cuttingCharges: number;
  polishMoldingCharges: number;
  loadingTransportCharges: number;
  manualAdjustmentLabel: string;
  manualAdjustmentAmount: number; // positive (add) or negative (subtract) — کمی بیشی
  advancePaid: number;
}

export interface SavedOptimizerJob {
  id: string;
  name: string;
  savedAt: string;
  unit: UnitType;
  strategy: OptimizationStrategy;
  slabConfig: StockSlabConfig;
  parts: CutPartInput[];
  defectZones: DefectZone[];
  photoId?: string | null;
}
