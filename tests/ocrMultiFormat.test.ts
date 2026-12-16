import { parseDairyBillText } from '../src/services/billParser.ts';
import type { BillFormatFamily } from '../src/types/ocr.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

interface SampleTestCase {
  id: string;
  sourceFile: string;
  expectedFormat: BillFormatFamily;
  expectedLikelyDairy: boolean;
  blocks: string[];
  expected: {
    societyName?: string | null;
    farmerCode?: string | null;
    farmerName?: string | null;
    billNumber?: string | null;
    collectionDate?: string | null;
    shift?: 'Morning' | 'Evening' | null;
    milkType?: 'Buffalo' | 'Cow' | 'Mixed' | null;
    quantityLiters?: number | null;
    fatPercent?: number | null;
    snfPercent?: number | null;
    proteinPercent?: number | null;
    waterStatus?: string | null;
    ratePerLiter?: number | null;
    totalAmount?: number | null;
  };
}

const SAMPLE_TEST_CASES: SampleTestCase[] = [
  {
    id: 'amul_01_download',
    sourceFile: 'download.jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      '---------Milk Purchase Slip---------\nSociety Name :DHARNIDHAR PUR DUA\n(13998)\nDate:04-11-2026 (E)\nRecord No:9067',
      'Code: 000051 Sr.No:0018\nCens:0000000000000051\nName:DHIRENDRA SINGH\nQty(Lt):4.46 [Buff]\nFAT:8.80  SNF:9.80\nWATER :0\nRt:77.16  Amt:344.13\n----------AMUL AMCS----------\nUser: 1\nPrint Time:04-11-2026 18:44',
    ],
    expected: {
      societyName: 'DHARNIDHAR PUR DUA',
      farmerCode: '000051',
      farmerName: 'DHIRENDRA SINGH',
      billNumber: '9067',
      collectionDate: '2026-11-04',
      shift: 'Evening',
      milkType: 'Buffalo',
      quantityLiters: 4.46,
      fatPercent: 8.8,
      snfPercent: 9.8,
      proteinPercent: null,
      waterStatus: '0',
      ratePerLiter: 77.16,
      totalAmount: 344.13,
    },
  },
  {
    id: 'amul_02_download_1',
    sourceFile: 'download (1).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      '---------Milk Purchase Slip---------\nSociety Name :DHARNIDHAR PUR DUA\n(13998)\nDate:02-11-2026 (E)\nRecord No:8957',
      'Code: 000030 Sr.No:0007\nCens:0000000000000030\nName:NITIN YADAV\nQty(Lt):0.68 [Buff]\nFAT:11.9  SNF:9.80\nWATER :0\nRt:102.5  Amt:69.75\n----------AMUL AMCS----------\nUser: 1\nPrint Time:02-11-2026 17:56',
    ],
    expected: {
      farmerCode: '000030',
      farmerName: 'NITIN YADAV',
      billNumber: '8957',
      collectionDate: '2026-11-02',
      shift: 'Evening',
      milkType: 'Buffalo',
      quantityLiters: 0.68,
      fatPercent: 11.9,
      snfPercent: 9.8,
      waterStatus: '0',
      ratePerLiter: 102.5,
      totalAmount: 69.75,
    },
  },
  {
    id: 'amul_03_wrapped_society_download_2',
    sourceFile: 'download (2).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      '---------Milk Purchase Slip---------\nSociety Name :MANJHANPUR DUA (16\n699)\nDate:02-10-2026 (E)\nRecord No:3017',
      'Code: 000021 Sr.No:0001\nCens:0000000000000021\nName:ANSHUMAN SINGH\nQty(Lt):5.6 [Buff]\nFAT:9.60  SNF:9.50\nWATER :1\nRt:83.72  Amt:468.83\n----------AMUL AMCS----------',
    ],
    expected: {
      societyName: 'MANJHANPUR DUA (16699)',
      farmerCode: '000021',
      farmerName: 'ANSHUMAN SINGH',
      billNumber: '3017',
      collectionDate: '2026-10-02',
      shift: 'Evening',
      milkType: 'Buffalo',
      quantityLiters: 5.6,
      fatPercent: 9.6,
      snfPercent: 9.5,
      waterStatus: '1',
      ratePerLiter: 83.72,
      totalAmount: 468.83,
    },
  },
  {
    id: 'amul_04_banner_overlay_download_3',
    sourceFile: 'download (3).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'कोई बता सकता है कितना लीटर दूध है\n---------Milk Purchase Slip---------\nSociety Name :DUBBI DUA (14085)\nDate:19-10-2024 (M)\nRecord No:10853',
      'Code: 000069 Sr.No:0009\nCens:0000000000000069\nName:000069\nQty(Lt):3.7 [Buff]\nFAT:7.00  SNF:9.40\nWATER :1\nRt:53.90  Amt:199.43\n----------AMUL AMCS----------\nUser: 14085',
    ],
    expected: {
      societyName: 'DUBBI DUA (14085)',
      farmerCode: '000069',
      farmerName: '000069',
      billNumber: '10853',
      collectionDate: '2024-10-19',
      shift: 'Morning',
      milkType: 'Buffalo',
      quantityLiters: 3.7,
      fatPercent: 7.0,
      snfPercent: 9.4,
      waterStatus: '1',
      ratePerLiter: 53.9,
      totalAmount: 199.43,
    },
  },
  {
    id: 'amul_05_duplicate_slip_download_4',
    sourceFile: 'download (4).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Aj ka Rate\n---------Duplicate Slip---------\nSociety Name :DHARNIDHAR PUR DUA\n(13998)\nDate:04-11-2026 (M)\nRecord No:9049',
      'Code: 000010 Sr.No:0026\nName:ALOK KUMAR\nQty(Lt):1.14 [Buffalo]\nFAT:11.6  SNF:10.0\nRt:100.1  Amt:114.14\n----------AMUL AMCS----------',
    ],
    expected: {
      farmerCode: '000010',
      farmerName: 'ALOK KUMAR',
      billNumber: '9049',
      collectionDate: '2026-11-04',
      shift: 'Morning',
      milkType: 'Buffalo',
      quantityLiters: 1.14,
      fatPercent: 11.6,
      snfPercent: 10.0,
      waterStatus: null,
      ratePerLiter: 100.1,
      totalAmount: 114.14,
    },
  },
  {
    id: 'amul_06_multi_slip_strip_download_6',
    sourceFile: 'download (6).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Date:14-09-2026 (M)\nRecord No:594\nCode: 000001 Sr.No:0002\nName:ASHUTOSH\nQty(Lt):57.17 [Buff]\nFAT:6.10  SNF:9.40\nWATER :0\nRt:55.02  Amt:3145.49\n----------AMUL AMCS----------',
      '---------Milk Purchase Slip---------\nSociety Name :Hridaypur dua (20355)\nDate:14-09-2026 (M)\nRecord No:595\nCode: 000001 Sr.No:0003\nName:ASHUTOSH\nQty(Lt):34.87 [Cow]\nFAT:4.80  SNF:8.80\nWATER :0',
    ],
    expected: {
      societyName: 'Hridaypur dua (20355)',
      farmerCode: '000001',
      farmerName: 'ASHUTOSH',
      billNumber: '595',
      collectionDate: '2026-09-14',
      shift: 'Morning',
      milkType: 'Cow',
      quantityLiters: 34.87,
      fatPercent: 4.8,
      snfPercent: 8.8,
      waterStatus: '0',
    },
  },
  {
    id: 'amul_07_print_time_trap_images_9',
    sourceFile: 'images (9).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Print Time:07-11-2026 07:34\n---------Milk Purchase Slip---------\nSociety Name :Akondha (5701)\nDate:08-11-2026 (M)\nRecord No:637',
      'Code: 000009 Sr.No:0003\nName:Abhishek\nQty(Lt):3.8 [Cow]\nFAT:4.60  SNF:8.60\nWATER :8\nRt:45.26  Amt:171.99\n----------AMUL AMCS----------',
    ],
    expected: {
      societyName: 'Akondha (5701)',
      farmerCode: '000009',
      farmerName: 'Abhishek',
      billNumber: '637',
      collectionDate: '2026-11-08', // Must NOT pick previous slip Print Time 07-11-2026!
      shift: 'Morning',
      milkType: 'Cow',
      quantityLiters: 3.8,
      fatPercent: 4.6,
      snfPercent: 8.6,
      waterStatus: '8',
      ratePerLiter: 45.26,
      totalAmount: 171.99,
    },
  },
  {
    id: 'dcs_08_partial_amount_download_8',
    sourceFile: 'download (8).jpeg',
    expectedFormat: 'dcs_collection_slip',
    expectedLikelyDairy: true,
    blocks: [
      'Farmer Collection Slip\nDATE:01/11/26  SHIFT:E\nDCS ID: 00904204022\nDCS NAME: SHIVPUR',
      'F. ID: 0002\nF. NAME: Ankit Kumar\nMILK TYPE : MIX\nFAT : 7.60\nSNF : 9.80\nWater : 14.50\nRATE : 62.81\nWEIGHT : 18.66 L\nAMOUNT : .50\nPRINT: 01/11/26 17:46 PM',
    ],
    expected: {
      societyName: 'SHIVPUR',
      farmerCode: '0002',
      farmerName: 'Ankit Kumar',
      billNumber: '00904204022',
      collectionDate: '2026-11-01',
      shift: 'Evening',
      milkType: 'Mixed',
      quantityLiters: 18.66,
      fatPercent: 7.6,
      snfPercent: 9.8,
      proteinPercent: null,
      waterStatus: '14.50',
      ratePerLiter: 62.81,
      totalAmount: null, // Partially blurred `.50` must NEVER be invented!
    },
  },
  {
    id: 'dcs_09_no_farmer_fields_download_10',
    sourceFile: 'download (10).jpeg',
    expectedFormat: 'dcs_collection_slip',
    expectedLikelyDairy: true,
    blocks: [
      'Reels\nFarmer Collection Slip\nDATE:01/12/26  SHIFT:E\nDCS ID: 00904204022\nDCS NAME: SHIVPUR\nMILK TYPE : MIX',
      'FAT : 8.00\nSNF : 9.20\nWater : 2\nRATE : 66.11\nWEIGHT : 18.91 L\nAMOUNT : ???.50\nPRINT: 01/12/26 18:21 PM',
    ],
    expected: {
      societyName: 'SHIVPUR',
      farmerCode: null,
      farmerName: null,
      collectionDate: '2026-12-01',
      shift: 'Evening',
      milkType: 'Mixed',
      quantityLiters: 18.91,
      fatPercent: 8.0,
      snfPercent: 9.2,
      waterStatus: '2',
      ratePerLiter: 66.11,
      totalAmount: null,
    },
  },
  {
    id: 'amcu_10_mobile_analyzer_images_6',
    sourceFile: 'images (6).jpeg',
    expectedFormat: 'mobile_amcu',
    expectedLikelyDairy: true,
    blocks: [
      'Hindustan Thermostatics\nUnknown Farmer (1)\n00000000\nDate : 04 01 10\nTime : PM',
      'QTY ................... 4.98 lt\nFAT .................... 4.6 %\nSNF .................... 8.4 %\nCLR ....................\nDENSITY ................ 27.7\nLACTOSE ................ 4.0\nSALTS .................. 0.6\nPROTEIN ................ 3.1\nTEMP ................... 33.5\nADDED WATER ............ 5.9\nFREEZING POINT ......... 0.5\nMILK TYPE .............. COW\nRATE .................. 43.74\nRATE/LT ............... 43.74\nTOTAL AMOUNT ...... Rs. 218.26\nSTATUS ............. ACCEPTED\n2010-01-04 19:01:40\nMobile AMCU ( www.amcu.in )',
    ],
    expected: {
      societyName: 'Hindustan Thermostatics',
      collectionDate: '2010-01-04',
      shift: 'Evening',
      milkType: 'Cow',
      quantityLiters: 4.98,
      fatPercent: 4.6,
      snfPercent: 8.4,
      proteinPercent: 3.1,
      waterStatus: '5.9',
      ratePerLiter: 43.74,
      totalAmount: 218.26,
    },
  },
  {
    id: 'neg_11_fuel_receipt_images_7',
    sourceFile: 'images (7).jpeg',
    expectedFormat: 'non_dairy_or_unknown',
    expectedLikelyDairy: false,
    blocks: [
      'COCO HITECH CITY IOCL\nPLOT NO-7 HITECH CITY\n21-MAR-2019 06:32:05\nINVOICE NO: 1433757\nVEH. NO : NOT ENTERED',
      'PRODUCT: Product 3\nDENSITY: 0.3 kg/m3\nRATE : 79.91 INR/Ltr\nVOLUME: 6.38 Ltr\nAMOUNT: 510.00 INR\nIndianOil',
    ],
    expected: {},
  },
  {
    id: 'neg_12_ration_receipt_images_4',
    sourceFile: 'images (4).jpeg',
    expectedFormat: 'non_dairy_or_unknown',
    expectedLikelyDairy: false,
    blocks: [
      'IMPDS RECEIPT\nDate : 07/06/2021 Time : 15:40:49\nReceipt No : 287241048046\nShop ID : 20600258\nCard No : 219041135556\nRice(25) 25.00 3.00 75.00\nTotal Amount : 76.00',
    ],
    expected: {},
  },
  {
    id: 'amul_13_garbled_milk_type_download_7',
    sourceFile: 'download (7).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Quality Milk\n---------Milk Purchase Slip---------\nSociety Name :MANJHANPUR DUA (16\n699)\nDate:28-09-2026 (E)\nRecord No:2714',
      'Code: 000021 Sr.No:0031\nName:ANSHUMAN SINGH\nQty(Lt):4.98 Ed(F?)\nFAT:10.6  SNF:9.70\nWATER 0\nRt:91.92  Amt:457.76\n----------AMUL AMCS----------',
    ],
    expected: {
      societyName: 'MANJHANPUR DUA (16699)',
      farmerCode: '000021',
      farmerName: 'ANSHUMAN SINGH',
      billNumber: '2714',
      collectionDate: '2026-09-28',
      shift: 'Evening',
      milkType: null, // Garbled `Ed(F?)` must stay null (never guessed!)
      quantityLiters: 4.98,
      fatPercent: 10.6,
      snfPercent: 9.7,
      waterStatus: '0',
      ratePerLiter: 91.92,
      totalAmount: 457.76,
    },
  },
  {
    id: 'amul_14_crumpled_glare_images_2',
    sourceFile: 'images (2).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Milk Purchase Slip\nSociety Name : ARIFPUR BHONDA\nDate:01-06-2026 (M)\nRecord No:348',
      'Code: 000095 Sr.No:0016\nName:SHER SINGH\nQty(Lt):1.15 [Cow]\nFAT:6.4  SNF:9.50\nRt:??  Amt:??\n----------AMUL AMCS----------',
    ],
    expected: {
      societyName: 'ARIFPUR BHONDA',
      farmerCode: '000095',
      farmerName: 'SHER SINGH',
      billNumber: '348',
      collectionDate: '2026-06-01',
      shift: 'Morning',
      milkType: 'Cow',
      quantityLiters: 1.15,
      fatPercent: 6.4,
      snfPercent: 9.5,
      ratePerLiter: null,
      totalAmount: null,
    },
  },
  {
    id: 'amul_15_cut_header_images_8',
    sourceFile: 'images (8).jpeg',
    expectedFormat: 'amul_amcs',
    expectedLikelyDairy: true,
    blocks: [
      'Society Name :allhedapur (4791)\nDate:26-04-2026 (M)\nRecord No:730',
      'Code:000003 Sr.No:0006\nCens:0000000000000003\nName:SACHIN CHAUHAN\nQty(Lt):0.98 [Buffalo]\nFAT:12.0  SNF:9.50\nRt:103.4  Amt:101.33\n----------AMUL AMCS----------',
    ],
    expected: {
      societyName: 'allhedapur (4791)',
      farmerCode: '000003',
      farmerName: 'SACHIN CHAUHAN',
      billNumber: '730',
      collectionDate: '2026-04-26',
      shift: 'Morning',
      milkType: 'Buffalo',
      quantityLiters: 0.98,
      fatPercent: 12.0,
      snfPercent: 9.5,
      waterStatus: null,
      ratePerLiter: 103.4,
      totalAmount: 101.33,
    },
  },
  {
    id: 'neg_16_restaurant_gst_images',
    sourceFile: 'images.jpeg',
    expectedFormat: 'non_dairy_or_unknown',
    expectedLikelyDairy: false,
    blocks: [
      'B I L L\nBill No: 322  Date: 01-Jul-2017\n1 RAVA IDLI 2 Plt 50 100\n4 MASALA DOSA 2 Plt 78 156\nTaxable Amount: 480.20\nCGST @ 9%: 43.22\nSGST @ 9%: 43.22\nTOTAL: 566.64',
    ],
    expected: {},
  },
  {
    id: 'neg_17_retail_ghee_images_1',
    sourceFile: 'images (1).jpeg',
    expectedFormat: 'non_dairy_or_unknown',
    expectedLikelyDairy: false,
    blocks: [
      'GSTIN: 07AAACK...\nAMUL GHEE DOSI 1L 485.00\nAMUL MARGARINE 100G 30.00\nSUBTOTAL 515.00\nTOTAL 515.00\nCHANGE DUE 5.00',
    ],
    expected: {},
  },
];

type MetricKey = keyof SampleTestCase['expected'];
const trackedMetrics: MetricKey[] = [
  'societyName',
  'farmerCode',
  'farmerName',
  'billNumber',
  'collectionDate',
  'shift',
  'milkType',
  'quantityLiters',
  'fatPercent',
  'snfPercent',
  'proteinPercent',
  'waterStatus',
  'ratePerLiter',
  'totalAmount',
];

const stats = new Map<
  MetricKey,
  { tested: number; correct: number; missing: number; incorrect: number }
>();
for (const key of trackedMetrics) {
  stats.set(key, { tested: 0, correct: 0, missing: 0, incorrect: 0 });
}

for (const tc of SAMPLE_TEST_CASES) {
  const parsed = parseDairyBillText(tc.blocks);

  assertEqual(
    parsed.detectedFormat,
    tc.expectedFormat,
    `${tc.id}: expected format ${tc.expectedFormat}, got ${parsed.detectedFormat}`
  );
  assertEqual(
    parsed.isLikelyDairyBill,
    tc.expectedLikelyDairy,
    `${tc.id}: isLikelyDairyBill mismatch`
  );

  for (const key of trackedMetrics) {
    if (!(key in tc.expected)) {
      continue;
    }
    const expVal = tc.expected[key];
    const actualField =
      key === 'waterStatus' ? parsed.waterStatus : parsed[key];
    const actVal = actualField?.value ?? null;

    const bucket = stats.get(key)!;
    bucket.tested += 1;

    if (actVal === expVal) {
      bucket.correct += 1;
    } else if (actVal === null) {
      bucket.missing += 1;
    } else {
      bucket.incorrect += 1;
    }

    assertEqual(
      actVal,
      expVal,
      `${tc.id} (${tc.sourceFile}) field "${key}"`
    );
  }
}

// Verify European decimal comma + leading-zero bill number edge case
const edgeParsed = parseDairyBillText([
  'SHREE KAMDHENU MILK SOCIETY\nBill No: 00084\nDate: 08-12-2026 (E)\nQty: 12,50 L\nFat: 6,5\nSNF: 8,9\nTotal Amount: Rs. 625.00',
]);
assertEqual(edgeParsed.billNumber.value, '00084', 'Leading zero bill number');
assertEqual(edgeParsed.quantityLiters.value, 12.5, 'Comma decimal quantity');
assertEqual(edgeParsed.fatPercent.value, 6.5, 'Comma decimal fat');
assertEqual(edgeParsed.snfPercent.value, 8.9, 'Comma decimal SNF');

// Scenario 1 & 3: No farmer name + only Society/DCS ID (not confused with date/amount)
const noNameSocietyId = parseDairyBillText([
  'FARMER COLLECTION SLIP\nDCS ID: 00904204022\nDCS NAME: PANCHALA DAIRY\nDate: 14-12-2026\nShift: M\nWeight: 10.50 L\nFat: 4.8 %\nSNF: 8.5 %\nRate/Litre: 42.00\nTotal Amount: 441.00',
]);
assertEqual(noNameSocietyId.isLikelyDairyBill, true, 'No farmer name still detected as dairy bill');
assertEqual(noNameSocietyId.farmerName.value, null, 'Missing farmer name stays null');
assertEqual(noNameSocietyId.farmerName.confidence, 'missing', 'Missing farmer name tier is missing');
assertEqual(noNameSocietyId.societyId?.value, '00904204022', 'DCS ID extracted as societyId');
assertEqual(noNameSocietyId.billNumber.value, '00904204022', 'DCS ID falls back cleanly to billNumber');
assertEqual(noNameSocietyId.ratePerLiter.value, 42.0, 'Rate extracted separately');
assertEqual(noNameSocietyId.totalAmount.value, 441.0, 'Total extracted separately');
assertEqual(noNameSocietyId.warnings.length, 0, 'No warnings when optional farmer name omitted');

// Scenario 4 & 5: Multi-column layout with Rate/L, Gross Amount, Deductions & Net Payable
const multiAmountCols = parseDairyBillText([
  'KAVERI MILK SOCIETY\nUnique Collection No: UCN-7741\nDate: 16-12-2026  Shift: Morning\nQty(L)  |  Fat  |  SNF  |  Rate/L  |  Gross Amt  |  Deduction  |  Net Payable\n10.00   |  4.5  |  8.5  |  52.00   |  520.00     |  20.00      |  500.00',
]);
assertEqual(multiAmountCols.billNumber.value, 'UCN-7741', 'Unique Collection No extracted');
assertEqual(multiAmountCols.ratePerLiter.value, 52.0, 'Columnar Rate/L extracted');
assertEqual(multiAmountCols.grossAmount?.value, 520.0, 'Columnar Gross Amt extracted');
assertEqual(multiAmountCols.deductionsAmount?.value, 20.0, 'Columnar Deduction extracted');
assertEqual(multiAmountCols.totalAmount.value, 500.0, 'Net Payable chosen as final totalAmount');

// Scenario 6: Total amount present, no Rate per Litre
const noRateBill = parseDairyBillText([
  'Sri Lakshmi Milk Society\nReceipt No: RCPT-0092\nMember No: M-1045\nFarmer Name: Karthikeyan S\nDate: 15-12-2026 (E)\nQty: 6.00 L\nFat: 5.0 %\nSNF: 8.7 %\nAmount: 270.00',
]);
assertEqual(noRateBill.farmerName.value, 'Karthikeyan S', 'Farmer name extracted');
assertEqual(noRateBill.billNumber.value, 'RCPT-0092', 'Receipt No extracted');
assertEqual(noRateBill.farmerCode.value, 'M-1045', 'Member No extracted');
assertEqual(noRateBill.ratePerLiter.value, null, 'Missing rate never invented from total');
assertEqual(noRateBill.totalAmount.value, 270.0, 'Total extracted when rate missing');

// Scenario 7: Hindi and Tamil bills
const hindiBill = parseDairyBillText([
  'श्री कृष्ण दुग्ध डेयरी समिति\nबिल नं: 0458\nकिसान कोड: K-209\nकिसान का नाम: रमेश यादव\nदिनांक: 12-12-2026  पाली: प्रातः\nमात्रा: 8.00\nफैट: 6.0\nएस.एन.एफ: 8.8\nदर: 50.00\nसकल राशि: 400.00\nकटौती: 15.00\nदेय राशि: 385.00',
]);
assertEqual(hindiBill.isLikelyDairyBill, true, 'Hindi dairy bill detected');
assertEqual(hindiBill.billNumber.value, '0458', 'Hindi bill no');
assertEqual(hindiBill.farmerCode.value, 'K-209', 'Hindi farmer code');
assertEqual(hindiBill.farmerName.value, 'रमेश यादव', 'Hindi farmer name');
assertEqual(hindiBill.ratePerLiter.value, 50.0, 'Hindi rate');
assertEqual(hindiBill.totalAmount.value, 385.0, 'Hindi net payable amount');

const tamilBill = parseDairyBillText([
  'சேலம் பால் உற்பத்தியாளர் சங்கம்\nரசீது எண்: TN-312\nஉறுப்பினர் எண்: F882\nதேதி: 10-12-2026  மாலை\nஅளவு: 5.00 L\nகொழுப்பு: 4.5 %\nஎஸ்.என்.எப்: 8.6 %\nலிட்டர் விலை: 40.00\nமொத்த தொகை: 200.00',
]);
assertEqual(tamilBill.isLikelyDairyBill, true, 'Tamil dairy bill detected');
assertEqual(tamilBill.billNumber.value, 'TN-312', 'Tamil receipt no');
assertEqual(tamilBill.farmerCode.value, 'F882', 'Tamil member no');
assertEqual(tamilBill.ratePerLiter.value, 40.0, 'Tamil rate per litre');
assertEqual(tamilBill.totalAmount.value, 200.0, 'Tamil total amount');

console.log('=== MULTI-FORMAT OCR TEST METRICS ===');
for (const [field, s] of stats.entries()) {
  const acc = s.tested > 0 ? Math.round((s.correct / s.tested) * 100) : 100;
  console.log(
    `${field}: tested=${s.tested}, correct=${s.correct}, incorrect=${s.incorrect}, missing=${s.missing}, accuracy=${acc}%`
  );
}
console.log('ALL_MULTI_FORMAT_OCR_TESTS_PASSED');
