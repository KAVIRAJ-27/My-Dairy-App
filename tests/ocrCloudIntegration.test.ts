import {
  getCloudOcrServiceUrl,
  isCloudOcrConfigured,
  isValidPaddleStructureResponse,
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

// Cloud OCR URL security checks (HTTPS enforced for remote hosts; HTTP allowed for local dev)
const prevOcrUrl = process.env.EXPO_PUBLIC_OCR_SERVICE_URL;
try {
  delete process.env.EXPO_PUBLIC_OCR_SERVICE_URL;
  assertEqual(getCloudOcrServiceUrl(), null, 'Unset OCR URL returns null');
  assertEqual(isCloudOcrConfigured(), false, 'Unset OCR URL is not configured');

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'https://my-dairy-ocr.onrender.com///';
  assertEqual(
    getCloudOcrServiceUrl(),
    'https://my-dairy-ocr.onrender.com',
    'HTTPS production URL accepted and trimmed'
  );
  assertEqual(isCloudOcrConfigured(), true, 'HTTPS production URL configured');

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'http://my-dairy-ocr.onrender.com';
  assertEqual(
    getCloudOcrServiceUrl(),
    null,
    'Plain HTTP rejected for public production host'
  );

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'http://192.168.1.25:8000/';
  assertEqual(
    getCloudOcrServiceUrl(),
    'http://192.168.1.25:8000',
    'LAN HTTP allowed for local device dev testing'
  );

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'http://10.0.2.2:8000';
  assertEqual(
    getCloudOcrServiceUrl(),
    'http://10.0.2.2:8000',
    'Android emulator HTTP allowed for local testing'
  );

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'http://localhost:8000';
  assertEqual(
    getCloudOcrServiceUrl(),
    'http://localhost:8000',
    'Localhost HTTP allowed for local testing'
  );

  process.env.EXPO_PUBLIC_OCR_SERVICE_URL = 'not-a-valid-url';
  assertEqual(getCloudOcrServiceUrl(), null, 'Malformed URL rejected');
} finally {
  if (prevOcrUrl === undefined) {
    delete process.env.EXPO_PUBLIC_OCR_SERVICE_URL;
  } else {
    process.env.EXPO_PUBLIC_OCR_SERVICE_URL = prevOcrUrl;
  }
}

// Cloud OCR response schema validation (protects automatic on-device fallback)
assertEqual(
  isValidPaddleStructureResponse(sampleApiResponse),
  true,
  'Valid PP-StructureV3 payload passes schema guard'
);
assertEqual(isValidPaddleStructureResponse(null), false, 'Null payload rejected');
assertEqual(isValidPaddleStructureResponse([]), false, 'Array payload rejected');
assertEqual(
  isValidPaddleStructureResponse({ ...sampleApiResponse, fields: null }),
  false,
  'Missing fields object rejected'
);
assertEqual(
  isValidPaddleStructureResponse({ ...sampleApiResponse, raw_text: 123 }),
  false,
  'Non-string raw_text rejected'
);
assertEqual(
  isValidPaddleStructureResponse({ ...sampleApiResponse, is_likely_dairy_bill: 'yes' }),
  false,
  'Non-boolean is_likely_dairy_bill rejected'
);
assertEqual(
  isValidPaddleStructureResponse({ ...sampleApiResponse, recognized_line_count: Number.NaN }),
  false,
  'NaN line count rejected'
);
assertEqual(
  isValidPaddleStructureResponse({
    ...sampleApiResponse,
    fields: { ...sampleApiResponse.fields, milk_quantity: 5.0 },
  }),
  false,
  'Primitive field entry rejected'
);
assertEqual(
  isValidPaddleStructureResponse({ ...sampleApiResponse, warnings: [123] }),
  false,
  'Invalid warnings array rejected'
);

console.log('ALL_CLOUD_OCR_MAPPING_TESTS_PASSED');
