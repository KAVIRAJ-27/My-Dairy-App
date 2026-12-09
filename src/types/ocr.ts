import type { MilkShift, MilkType } from '@/types/dairy';

export type FieldConfidence = 'high' | 'uncertain' | 'missing';

export interface ExtractedField<T> {
  value: T | null;
  confidence: FieldConfidence;
}

export interface OcrBillExtraction {
  farmerName: ExtractedField<string>;
  farmerCode: ExtractedField<string>;
  societyName: ExtractedField<string>;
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
  totalAmount: ExtractedField<number>;
  rawText: string;
  recognizedLineCount: number;
  warnings: string[];
}

export type OcrFieldKey =
  | 'farmerName'
  | 'farmerCode'
  | 'societyName'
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
  | 'totalAmount';

export type OcrConfidenceMap = Partial<Record<OcrFieldKey, FieldConfidence>>;
