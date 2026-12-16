import type { MilkShift, MilkType } from '@/types/dairy';

export type FieldConfidence = 'high' | 'uncertain' | 'missing';

export type ConfidenceTier = 'high' | 'medium' | 'low' | 'missing';

export type ValidationStatus = 'valid' | 'needs_review' | 'invalid' | 'missing';

export type BillFormatFamily =
  | 'amul_amcs'
  | 'dcs_collection_slip'
  | 'mobile_amcu'
  | 'generic_dairy'
  | 'non_dairy_or_unknown';

export interface ExtractedField<T> {
  value: T | null;
  confidence: FieldConfidence;
  confidenceTier?: ConfidenceTier;
  score?: number; // 0..100
  rawText?: string | null;
  sourceBlockIndex?: number | null;
  validationStatus?: ValidationStatus;
}

export interface OcrBillExtraction {
  farmerName: ExtractedField<string>;
  farmerCode: ExtractedField<string>;
  societyName: ExtractedField<string>;
  societyId?: ExtractedField<string>;
  billNumber: ExtractedField<string>;
  collectionDate: ExtractedField<string>;
  shift: ExtractedField<MilkShift>;
  milkType: ExtractedField<MilkType>;
  quantityLiters: ExtractedField<number>;
  fatPercent: ExtractedField<number>;
  snfPercent: ExtractedField<number>;
  proteinPercent: ExtractedField<number>;
  waterStatus?: ExtractedField<string>;
  ratePerLiter: ExtractedField<number>;
  grossAmount?: ExtractedField<number>;
  deductionsAmount?: ExtractedField<number>;
  totalAmount: ExtractedField<number>;
  rawText: string;
  recognizedLineCount: number;
  warnings: string[];
  detectedFormat?: BillFormatFamily;
  detectedFormatLabel?: string;
  formatConfidence?: number;
  isLikelyDairyBill?: boolean;
  multiReceiptCount?: number;
  preprocessingApplied?: string[];
  engineUsed?: 'paddleocr-pp-structurev3' | 'on-device';
  processingTimeMs?: number;
  extraIdentifiers?: Record<string, string>;
  extraQualityMetrics?: Record<string, string>;
}

export type OcrFieldKey =
  | 'farmerName'
  | 'farmerCode'
  | 'societyName'
  | 'societyId'
  | 'billNumber'
  | 'collectionDate'
  | 'shift'
  | 'milkType'
  | 'quantityLiters'
  | 'fatPercent'
  | 'snfPercent'
  | 'proteinPercent'
  | 'waterStatus'
  | 'ratePerLiter'
  | 'grossAmount'
  | 'deductionsAmount'
  | 'totalAmount';

export type OcrConfidenceMap = Partial<Record<OcrFieldKey, FieldConfidence>>;
export type OcrTierMap = Partial<Record<OcrFieldKey, ConfidenceTier>>;
