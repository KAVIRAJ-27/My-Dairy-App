import { buildMilkRecordsCsv } from '../src/services/csvFormatter.ts';
import type { MilkBillRecord } from '../src/types/dairy.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(message);
  }
}

const sample: MilkBillRecord[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    cloudId: '11111111-1111-4111-8111-111111111111',
    userId: '22222222-2222-4222-8222-222222222222',
    billNumber: 'B-101',
    collectionDate: '2026-12-20',
    shift: 'Morning',
    milkType: 'Cow',
    societyName: 'Sri "Lakshmi", Dairy',
    farmerName: 'Kavi',
    farmerCode: 'F01',
    quantityLiters: 5.5,
    fatPercent: 4.4,
    snfPercent: 8.6,
    proteinPercent: null,
    ratePerLiter: 40,
    totalAmount: 220,
    localImageUri: null,
    receiptImagePath: null,
    ocrRawText: null,
    syncStatus: 'synced',
    syncError: null,
    lastSyncedAt: '2026-12-20T06:00:00Z',
    entrySource: 'ocr_scan',
    isDemo: false,
    notes: 'Line1\nLine2',
    createdAt: '2026-12-20T06:00:00Z',
    updatedAt: '2026-12-20T06:00:00Z',
  },
];

const csv = buildMilkRecordsCsv(sample);
const lines = csv.split('\r\n');
assert(lines[0].startsWith('Farmer ID,Farmer Name,Date,'), 'CSV header row present');
assert(csv.includes('"Sri ""Lakshmi"", Dairy"'), 'Escapes quotes and commas cleanly');
assert(csv.includes('"Line1\nLine2"'), 'Escapes newlines cleanly');
assert(csv.includes(',40.00,220.00,synced,ocr_scan,'), 'Formats numbers and sync status');

console.log('ALL_CSV_EXPORT_TESTS_PASSED');
