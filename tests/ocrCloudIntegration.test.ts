import {
  mapPaddleStructureResponseToExtraction,
  type PaddleStructureApiResponse,
} from '../src/services/paddleOcrMapper.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

const sampleApiResponse: PaddleStructureApiResponse = {
  engine: 'paddleocr-pp-structurev3',
  model_profile: 'fast',
  detected_format: 'mobile_amcu',
  detected_format_label: 'Mobile AMCU Analyzer Slip',
  format_confidence: 95,
  is_likely_dairy_bill: true,
  multi_receipt_count: 1,
  processing_time_ms: 6840,
  detected_rotation_angle: 0,
  preprocessing_applied: ['edge_preserving_denoise'],
  warnings: [],
  fields: {
    farmer_name: {
      value: null,
      confidence: 0,
      confidence_tier: 'missing',
      raw_text: null,
      validation_status: 'missing',
      needs_review: false,
    },
    farmer_id: {
      value: '000051',
      confidence: 0.94,
      confidence_tier: 'high',
      raw_text: 'Code: 000051',
      validation_status: 'valid',
      needs_review: false,
    },
    society_name: {
      value: 'Hindustan Thermostatics',
      confidence: 0.92,
      confidence_tier: 'high',
      raw_text: 'Hindustan Thermostatics',
      validation_status: 'valid',
      needs_review: false,
    },
    society_id: {
      value: 'DCS-402',
      confidence: 0.91,
      confidence_tier: 'high',
      raw_text: 'DCS ID: DCS-402',
      validation_status: 'valid',
      needs_review: false,
    },
    bill_number: {
      value: null,
      confidence: 0,
      confidence_tier: 'missing',
      raw_text: null,
      validation_status: 'missing',
      needs_review: false,
    },
    date: {
      value: '2010-01-04',
      confidence: 0.91,
      confidence_tier: 'high',
      raw_text: 'Date : 04 01 10',
      validation_status: 'valid',
      needs_review: false,
    },
    session: {
      value: 'Evening',
      confidence: 0.89,
      confidence_tier: 'high',
      raw_text: 'Time : PM',
      validation_status: 'valid',
      needs_review: false,
    },
    milk_type: {
      value: 'Cow',
      confidence: 0.93,
      confidence_tier: 'high',
      raw_text: 'MILK TYPE : COW',
      validation_status: 'valid',
      needs_review: false,
    },
    milk_quantity: {
      value: 4.98,
      confidence: 0.96,
      confidence_tier: 'high',
      raw_text: 'QTY : 4.98 lt',
      validation_status: 'valid',
      needs_review: false,
    },
    fat_percentage: {
      value: 4.6,
      confidence: 0.97,
      confidence_tier: 'high',
      raw_text: 'FAT : 4.6 %',
      validation_status: 'valid',
      needs_review: false,
    },
    snf_percentage: {
      value: 8.4,
      confidence: 0.95,
      confidence_tier: 'high',
      raw_text: 'SNF : 8.4 %',
      validation_status: 'valid',
      needs_review: false,
    },
    protein_percentage: {
      value: 3.1,
      confidence: 0.91,
      confidence_tier: 'high',
      raw_text: 'PROTEIN : 3.1',
      validation_status: 'valid',
      needs_review: false,
    },
    water_percentage: {
      value: 5.9,
      confidence: 0.88,
      confidence_tier: 'high',
      raw_text: 'ADDED WATER : 5.9',
      validation_status: 'valid',
      needs_review: false,
    },
    rate_per_litre: {
      value: 43.74,
      confidence: 0.94,
      confidence_tier: 'high',
      raw_text: 'RATE : 43.74',
      validation_status: 'valid',
      needs_review: false,
    },
    gross_amount: {
      value: 228.26,
      confidence: 0.92,
      confidence_tier: 'high',
      raw_text: 'GROSS AMOUNT : 228.26',
      validation_status: 'valid',
      needs_review: false,
    },
    deductions_amount: {
      value: 10.0,
      confidence: 0.9,
      confidence_tier: 'high',
      raw_text: 'DEDUCTIONS : 10.00',
      validation_status: 'valid',
      needs_review: false,
    },
    total_amount: {
      value: 218.26,
      confidence: 0.65,
      confidence_tier: 'medium',
      raw_text: 'TOTAL AMOUNT : Rs. 218.26',
      validation_status: 'needs_review',
      needs_review: true,
    },
    extra_quality_metrics: {
      Density: '27.7',
      Lactose: '4',
    },
  },
  raw_text:
    'Hindustan Thermostatics\nDate : 04 01 10\nTime : PM\nQTY : 4.98 lt\nFAT : 4.6 %\nSNF : 8.4 %\nPROTEIN : 3.1\nADDED WATER : 5.9',
  recognized_line_count: 8,
};

const mapped = mapPaddleStructureResponseToExtraction(sampleApiResponse, [
  'exif_orientation_normalize',
]);

assertEqual(mapped.engineUsed, 'paddleocr-pp-structurev3', 'Engine identifier');
assertEqual(mapped.detectedFormat, 'mobile_amcu', 'Detected format');
assertEqual(mapped.farmerCode.value, '000051', 'Farmer ID');
assertEqual(mapped.farmerName.value, null, 'Missing farmer name stays null');
assertEqual(mapped.farmerName.confidence, 'missing', 'Missing farmer name tier');
assertEqual(mapped.billNumber.value, null, 'Missing bill number stays null');
assertEqual(mapped.quantityLiters.value, 4.98, 'Milk quantity');
assertEqual(mapped.fatPercent.value, 4.6, 'Fat %');
assertEqual(mapped.snfPercent.value, 8.4, 'SNF %');
assertEqual(mapped.proteinPercent.value, 3.1, 'Protein %');
assertEqual(mapped.waterStatus?.value, '5.9', 'Water %');
assertEqual(mapped.ratePerLiter.value, 43.74, 'Rate per litre');
assertEqual(mapped.societyId?.value, 'DCS-402', 'Society ID mapped');
assertEqual(mapped.grossAmount?.value, 228.26, 'Gross amount mapped');
assertEqual(mapped.deductionsAmount?.value, 10.0, 'Deductions amount mapped');
assertEqual(mapped.totalAmount.value, 218.26, 'Total amount');
assertEqual(mapped.totalAmount.confidence, 'uncertain', 'Medium confidence maps uncertain');
assertEqual(mapped.totalAmount.confidenceTier, 'medium', 'Medium tier preserved');
assertEqual(mapped.extraQualityMetrics?.Density, '27.7', 'Extra density preserved');
assertEqual(
  JSON.stringify(mapped.preprocessingApplied),
  JSON.stringify(['exif_orientation_normalize', 'edge_preserving_denoise']),
  'Preprocessing steps merged'
);

console.log('ALL_CLOUD_OCR_MAPPING_TESTS_PASSED');
