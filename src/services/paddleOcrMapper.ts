import { parseDairyBillText } from './billParser';
import type { MilkShift, MilkType } from '@/types/dairy';
import type {
  BillFormatFamily,
  ConfidenceTier,
  ExtractedField,
  FieldConfidence,
  OcrBillExtraction,
  ValidationStatus,
} from '@/types/ocr';

export interface PaddleStructureFieldPayload {
  value: string | number | null;
  confidence: number;
  confidence_tier: ConfidenceTier;
  raw_text?: string | null;
  bbox?: number[] | null;
  source_block_index?: number | null;
  validation_status?: ValidationStatus;
  needs_review?: boolean;
}

export interface PaddleStructureApiResponse {
  engine: string;
  model_profile: string;
  detected_format: BillFormatFamily;
  detected_format_label: string;
  format_confidence: number;
  is_likely_dairy_bill: boolean;
  multi_receipt_count: number;
  processing_time_ms: number;
  detected_rotation_angle?: number;
  preprocessing_applied?: string[];
  warnings?: string[];
  fields: {
    farmer_name: PaddleStructureFieldPayload;
    farmer_id: PaddleStructureFieldPayload;
    society_name: PaddleStructureFieldPayload;
    society_id?: PaddleStructureFieldPayload;
    bill_number: PaddleStructureFieldPayload;
    date: PaddleStructureFieldPayload;
    session: PaddleStructureFieldPayload;
    milk_type: PaddleStructureFieldPayload;
    milk_quantity: PaddleStructureFieldPayload;
    fat_percentage: PaddleStructureFieldPayload;
    snf_percentage: PaddleStructureFieldPayload;
    protein_percentage: PaddleStructureFieldPayload;
    water_percentage: PaddleStructureFieldPayload;
    rate_per_litre: PaddleStructureFieldPayload;
    gross_amount?: PaddleStructureFieldPayload;
    deductions_amount?: PaddleStructureFieldPayload;
    total_amount: PaddleStructureFieldPayload;
    extra_identifiers?: Record<string, string>;
    extra_quality_metrics?: Record<string, string>;
  };
  raw_text: string;
  recognized_line_count: number;
}

export function getCloudOcrServiceUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_OCR_SERVICE_URL?.trim() ?? '';
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return raw.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function isCloudOcrConfigured(): boolean {
  return getCloudOcrServiceUrl() !== null;
}

function mapTierToConfidence(tier: ConfidenceTier): FieldConfidence {
  if (tier === 'missing') return 'missing';
  if (tier === 'high') return 'high';
  return 'uncertain';
}

function mapApiField<T>(
  raw: PaddleStructureFieldPayload | undefined,
  transform: (v: string | number) => T | null
): ExtractedField<T> {
  if (!raw || raw.value === null || raw.value === undefined) {
    return {
      value: null,
      confidence: 'missing',
      confidenceTier: 'missing',
      score: 0,
      rawText: raw?.raw_text ?? null,
      sourceBlockIndex: raw?.source_block_index ?? null,
      validationStatus: 'missing',
    };
  }

  const parsedValue = transform(raw.value);
  if (parsedValue === null) {
    return {
      value: null,
      confidence: 'missing',
      confidenceTier: 'missing',
      score: 0,
      rawText: raw.raw_text ?? null,
      sourceBlockIndex: raw.source_block_index ?? null,
      validationStatus: 'missing',
    };
  }

  const tier: ConfidenceTier =
    raw.confidence_tier ??
    (raw.confidence >= 0.85 ? 'high' : raw.confidence >= 0.58 ? 'medium' : 'low');

  return {
    value: parsedValue,
    confidence: mapTierToConfidence(tier),
    confidenceTier: tier,
    score: Math.round(Math.max(0, Math.min(1, raw.confidence)) * 100),
    rawText: raw.raw_text ?? null,
    sourceBlockIndex: raw.source_block_index ?? null,
    validationStatus:
      raw.validation_status ?? (tier === 'high' ? 'valid' : 'needs_review'),
  };
}

function parseShiftValue(raw: string | number): MilkShift | null {
  const s = String(raw).trim().toLowerCase();
  if (s === 'morning' || s === 'm') return 'Morning';
  if (s === 'evening' || s === 'e') return 'Evening';
  return null;
}

function parseMilkTypeValue(raw: string | number): MilkType | null {
  const s = String(raw).trim().toLowerCase();
  if (s === 'cow') return 'Cow';
  if (s === 'buffalo' || s === 'buff') return 'Buffalo';
  if (s === 'mixed' || s === 'mix') return 'Mixed';
  return null;
}

function parseStringValue(raw: string | number): string | null {
  const s = String(raw).trim();
  return s ? s : null;
}

function parseNumberValue(raw: string | number): number | null {
  const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw));
  return Number.isFinite(num) ? num : null;
}

/**
 * Converts a PaddleOCR PP-StructureV3 FastAPI response into `OcrBillExtraction`,
 * preserving confidence & validation status and falling back to `billParser` only
 * for any unmapped text field present in raw_text.
 */
export function mapPaddleStructureResponseToExtraction(
  api: PaddleStructureApiResponse,
  clientPrepSteps: string[] = []
): OcrBillExtraction {
  const f = api.fields;
  const parserFallback = api.raw_text
    ? parseDairyBillText(api.raw_text.split(/\r?\n/))
    : null;

  const pickWithFallback = <T>(
    primary: ExtractedField<T>,
    secondary: ExtractedField<T> | undefined
  ): ExtractedField<T> => {
    if (primary.value !== null) return primary;
    if (secondary && secondary.value !== null) {
      return {
        ...secondary,
        confidence: 'uncertain',
        confidenceTier:
          secondary.confidenceTier === 'high' ? 'medium' : secondary.confidenceTier,
        validationStatus: 'needs_review',
      };
    }
    return primary;
  };

  return {
    farmerName: pickWithFallback(
      mapApiField(f.farmer_name, parseStringValue),
      parserFallback?.farmerName
    ),
    farmerCode: pickWithFallback(
      mapApiField(f.farmer_id, parseStringValue),
      parserFallback?.farmerCode
    ),
    societyName: pickWithFallback(
      mapApiField(f.society_name, parseStringValue),
      parserFallback?.societyName
    ),
    societyId: pickWithFallback(
      mapApiField(f.society_id, parseStringValue),
      parserFallback?.societyId
    ),
    billNumber: pickWithFallback(
      mapApiField(f.bill_number, parseStringValue),
      parserFallback?.billNumber
    ),
    collectionDate: pickWithFallback(
      mapApiField(f.date, parseStringValue),
      parserFallback?.collectionDate
    ),
    shift: pickWithFallback(
      mapApiField(f.session, parseShiftValue),
      parserFallback?.shift
    ),
    milkType: pickWithFallback(
      mapApiField(f.milk_type, parseMilkTypeValue),
      parserFallback?.milkType
    ),
    quantityLiters: pickWithFallback(
      mapApiField(f.milk_quantity, parseNumberValue),
      parserFallback?.quantityLiters
    ),
    fatPercent: pickWithFallback(
      mapApiField(f.fat_percentage, parseNumberValue),
      parserFallback?.fatPercent
    ),
    snfPercent: pickWithFallback(
      mapApiField(f.snf_percentage, parseNumberValue),
      parserFallback?.snfPercent
    ),
    proteinPercent: pickWithFallback(
      mapApiField(f.protein_percentage, parseNumberValue),
      parserFallback?.proteinPercent
    ),
    waterStatus: pickWithFallback(
      mapApiField(f.water_percentage, parseStringValue),
      parserFallback?.waterStatus
    ),
    ratePerLiter: pickWithFallback(
      mapApiField(f.rate_per_litre, parseNumberValue),
      parserFallback?.ratePerLiter
    ),
    grossAmount: pickWithFallback(
      mapApiField(f.gross_amount, parseNumberValue),
      parserFallback?.grossAmount
    ),
    deductionsAmount: pickWithFallback(
      mapApiField(f.deductions_amount, parseNumberValue),
      parserFallback?.deductionsAmount
    ),
    totalAmount: pickWithFallback(
      mapApiField(f.total_amount, parseNumberValue),
      parserFallback?.totalAmount
    ),
    rawText: api.raw_text ?? '',
    recognizedLineCount: api.recognized_line_count ?? 0,
    warnings: [...(api.warnings ?? [])],
    detectedFormat: api.detected_format,
    detectedFormatLabel: api.detected_format_label,
    formatConfidence: api.format_confidence,
    isLikelyDairyBill: api.is_likely_dairy_bill,
    multiReceiptCount: api.multi_receipt_count,
    preprocessingApplied: Array.from(
      new Set([...clientPrepSteps, ...(api.preprocessing_applied ?? [])])
    ),
    engineUsed: 'paddleocr-pp-structurev3',
    processingTimeMs: api.processing_time_ms,
    extraIdentifiers:
      api.fields.extra_identifiers && Object.keys(api.fields.extra_identifiers).length > 0
        ? api.fields.extra_identifiers
        : parserFallback?.extraIdentifiers,
    extraQualityMetrics: api.fields.extra_quality_metrics,
  };
}
