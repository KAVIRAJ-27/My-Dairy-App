import {
  compareIsoTimestamps,
  isExpiredSessionError,
  isMatchingDuplicateBill,
  isValidUserReceiptPath,
  MAX_STORAGE_UPLOAD_BYTES,
  resolvePullConflict,
  resolvePushConflict,
  SIGNED_URL_TTL_SECONDS,
} from '../src/services/conflictResolver.ts';
import {
  buildCanonicalReceiptPath,
  mapRecordToSupabaseInsert,
  mapSupabaseRowToLocalInput,
} from '../src/services/syncMapper.ts';
import type { MilkBillRecord } from '../src/types/dairy.ts';
import type { Database } from '../src/types/database.ts';

type SupabaseMilkRow = Database['public']['Tables']['milk_records']['Row'];

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

function assertThrows(fn: () => unknown, pattern: RegExp, message: string): void {
  try {
    fn();
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    if (!pattern.test(text)) {
      throw new Error(`${message}: unexpected error message "${text}"`);
    }
    return;
  }
  throw new Error(`${message}: expected function to throw`);
}

const FARMER_A = '11111111-1111-4111-8111-111111111111';
const FARMER_B = '22222222-2222-4222-8222-222222222222';

function makeLocalRecord(overrides: Partial<MilkBillRecord> = {}): MilkBillRecord {
  const id = overrides.id ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  return {
    id,
    cloudId: overrides.cloudId ?? id,
    userId: overrides.userId !== undefined ? overrides.userId : FARMER_A,
    billNumber: 'B-101',
    collectionDate: '2026-12-20',
    shift: 'Morning',
    milkType: 'Cow',
    societyName: 'Kaveri Milk Society',
    farmerName: 'Farmer A',
    farmerCode: 'F101',
    quantityLiters: 5.0,
    fatPercent: 4.5,
    snfPercent: 8.5,
    proteinPercent: 3.2,
    ratePerLiter: 40.0,
    totalAmount: 200.0,
    localImageUri: null,
    receiptImagePath: null,
    ocrRawText: null,
    syncStatus: 'pending',
    syncError: null,
    lastSyncedAt: null,
    entrySource: 'ocr_scan',
    isDemo: false,
    notes: '',
    createdAt: '2026-12-20T06:00:00.000Z',
    updatedAt: '2026-12-20T06:05:00.000Z',
    ...overrides,
  };
}

function makeRemoteRow(overrides: Partial<SupabaseMilkRow> = {}): SupabaseMilkRow {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    user_id: FARMER_A,
    record_date: '2026-12-20',
    session: 'morning',
    milk_type: 'cow',
    bill_number: 'B-101',
    milk_quantity: 5.0,
    fat_percentage: 4.5,
    snf_percentage: 8.5,
    protein_percentage: 3.2,
    rate_per_litre: 40.0,
    amount: 200.0,
    society_name: 'Kaveri Milk Society',
    farmer_name: 'Farmer A',
    farmer_code: 'F101',
    receipt_image_path: null,
    notes: null,
    created_at: '2026-12-20T06:00:00.000Z',
    updated_at: '2026-12-20T06:05:00.000Z',
    ...overrides,
  };
}

// 1. Storage path & signed URL security
assertEqual(SIGNED_URL_TTL_SECONDS, 900, 'Signed URL TTL tightened to 15 minutes');
assertEqual(MAX_STORAGE_UPLOAD_BYTES, 2 * 1024 * 1024, 'Upload cap set to 2 MB');

const pathA = buildCanonicalReceiptPath({
  userId: FARMER_A,
  collectionDate: '2026-12-20',
  cloudId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  billNumber: 'B-101',
  extension: 'jpg',
});
assertEqual(isValidUserReceiptPath(pathA, FARMER_A), true, 'Canonical owner path allowed');
assertEqual(isValidUserReceiptPath(pathA, FARMER_B), false, 'Cross-user path blocked');
assertEqual(
  isValidUserReceiptPath(`${FARMER_A}/2026/12/../../${FARMER_B}/x.jpg`, FARMER_A),
  false,
  'Path traversal blocked'
);
assertEqual(
  isValidUserReceiptPath(`${FARMER_A}/flat.jpg`, FARMER_A),
  false,
  'Flat non-YYYY/MM path blocked'
);
assertEqual(
  isValidUserReceiptPath(`${FARMER_A}/2026/12/script.svg`, FARMER_A),
  false,
  'Non-image extension blocked'
);

// 2. Expired session detection
assertEqual(isExpiredSessionError('JWT expired'), true, 'Detects JWT expired');
assertEqual(isExpiredSessionError('PGRST301'), true, 'Detects PGRST301');
assertEqual(
  isExpiredSessionError('refresh_token_not_found'),
  true,
  'Detects missing refresh token'
);
assertEqual(
  isExpiredSessionError('Network request failed'),
  false,
  'Does not treat network error as expired session'
);

// 3. Duplicate bill detection regression checks
const localBill1 = makeLocalRecord({ billNumber: 'B-101', totalAmount: 200 });
const remoteBill2SameAmt = makeRemoteRow({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  bill_number: 'B-102',
  amount: 200,
});
assertEqual(
  isMatchingDuplicateBill(localBill1, remoteBill2SameAmt),
  false,
  'Distinct printed bill numbers with identical amount are NOT duplicates'
);
const remoteBill1Dup = makeRemoteRow({
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  bill_number: ' b-101 ',
  amount: 200,
});
assertEqual(
  isMatchingDuplicateBill(localBill1, remoteBill1Dup),
  true,
  'Same printed bill number (case/space-insensitive) on same date+shift IS duplicate'
);
const noBillLocal = makeLocalRecord({ billNumber: '', milkType: 'Cow', quantityLiters: 5, totalAmount: 200 });
assertEqual(
  isMatchingDuplicateBill(
    noBillLocal,
    makeRemoteRow({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      bill_number: null,
      milk_type: 'cow',
      milk_quantity: 5,
      amount: 200,
    })
  ),
  true,
  'Missing bill number matches exact date+shift+type+qty+amount'
);
assertEqual(
  isMatchingDuplicateBill(
    noBillLocal,
    makeRemoteRow({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      bill_number: null,
      milk_type: 'buffalo',
      milk_quantity: 5,
      amount: 200,
    })
  ),
  false,
  'Missing bill number does NOT collapse different milk types'
);

// 4. Timestamp comparison & conflict resolution
assertEqual(
  compareIsoTimestamps('2026-12-20T12:00:00+05:30', '2026-12-20T06:30:00.000Z'),
  0,
  'Equivalent timezone-offset timestamps compare equal'
);
assertEqual(
  resolvePushConflict({
    local: makeLocalRecord({
      updatedAt: '2026-12-20T07:00:00Z',
      lastSyncedAt: '2026-12-20T06:00:00Z',
    }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T08:00:00Z' }),
  }),
  'pull_remote_newer',
  'Concurrent newer cloud edit wins over older local edit'
);
assertEqual(
  resolvePushConflict({
    local: makeLocalRecord({
      updatedAt: '2026-12-20T09:00:00Z',
      lastSyncedAt: '2026-12-20T06:00:00Z',
    }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T08:00:00Z' }),
  }),
  'push_local',
  'Newer local edit wins over older cloud edit'
);
assertEqual(
  resolvePushConflict({
    local: makeLocalRecord({
      updatedAt: '2026-12-20T07:00:00Z',
      lastSyncedAt: '2026-12-20T06:00:00Z',
    }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T06:00:00Z' }),
  }),
  'push_local',
  'Unchanged remote fast-forwards local edit'
);
assertEqual(
  resolvePullConflict({
    local: makeLocalRecord({ syncStatus: 'synced', updatedAt: '2026-12-20T06:05:00Z' }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T06:05:00Z' }),
    isQueuedForDeletion: true,
  }),
  'skip_pending_delete',
  'Never resurrects offline-deleted record'
);
assertEqual(
  resolvePullConflict({
    local: makeLocalRecord({ syncStatus: 'pending', updatedAt: '2026-12-20T06:05:00Z' }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T09:00:00Z' }),
    isQueuedForDeletion: false,
  }),
  'skip_local_unsynced',
  'Skips unsynced local record during pull so push conflict resolver handles it'
);
assertEqual(
  resolvePullConflict({
    local: makeLocalRecord({ syncStatus: 'synced', updatedAt: '2026-12-20T06:05:00Z' }),
    remote: makeRemoteRow({ updated_at: '2026-12-20T06:05:00Z' }),
    isQueuedForDeletion: false,
  }),
  'noop_up_to_date',
  'Skips redundant write for unchanged synced row'
);

// 5. Mapper ownership checks & cloud timestamp preservation
assertThrows(
  () => mapRecordToSupabaseInsert(makeLocalRecord({ isDemo: true }), FARMER_A, null),
  /Demo records/,
  'Blocks demo record upload'
);
assertThrows(
  () => mapRecordToSupabaseInsert(makeLocalRecord({ userId: FARMER_B }), FARMER_A, null),
  /different farmer/,
  'Blocks uploading Farmer B record as Farmer A'
);
assertThrows(
  () =>
    mapRecordToSupabaseInsert(
      makeLocalRecord({ userId: FARMER_A }),
      FARMER_A,
      `${FARMER_B}/2026/12/bill.jpg`
    ),
  /receipt image path/,
  'Blocks linking Farmer B receipt image path inside Farmer A row'
);

const pulledInput = mapSupabaseRowToLocalInput(
  makeRemoteRow({
    created_at: '2026-12-18T06:00:00.000Z',
    updated_at: '2026-12-20T10:15:30.000Z',
  }),
  null
);
assertEqual(pulledInput.createdAt, '2026-12-18T06:00:00.000Z', 'Preserves cloud created_at');
assertEqual(pulledInput.updatedAt, '2026-12-20T10:15:30.000Z', 'Preserves cloud updated_at');
assertEqual(
  pulledInput.lastSyncedAt,
  '2026-12-20T10:15:30.000Z',
  'Sets lastSyncedAt to cloud updated_at'
);

// 6. Simulated multi-user isolation (Farmer A: 5 records, Farmer B: 3 records)
const simulatedDb: SupabaseMilkRow[] = [];
const simulatedStorage = new Map<string, string>();
const selectAs = (uid: string) => simulatedDb.filter((r) => r.user_id === uid);
const readStorageAs = (uid: string, objectPath: string) =>
  isValidUserReceiptPath(objectPath, uid) ? (simulatedStorage.get(objectPath) ?? null) : null;

for (let i = 1; i <= 5; i += 1) {
  const id = `a0000000-0000-4000-8000-00000000000${i}`;
  const imgPath = buildCanonicalReceiptPath({
    userId: FARMER_A,
    collectionDate: '2026-12-20',
    cloudId: id,
    billNumber: `A-${i}`,
  });
  const payload = mapRecordToSupabaseInsert(
    makeLocalRecord({ id, cloudId: id, userId: FARMER_A, billNumber: `A-00${i}` }),
    FARMER_A,
    imgPath
  );
  simulatedStorage.set(imgPath, `bytes-a-${i}`);
  simulatedDb.push(makeRemoteRow({ ...payload, id, user_id: FARMER_A, receipt_image_path: imgPath }));
}
for (let i = 1; i <= 3; i += 1) {
  const id = `b0000000-0000-4000-8000-00000000000${i}`;
  const imgPath = buildCanonicalReceiptPath({
    userId: FARMER_B,
    collectionDate: '2026-12-20',
    cloudId: id,
    billNumber: `B-${i}`,
  });
  const payload = mapRecordToSupabaseInsert(
    makeLocalRecord({ id, cloudId: id, userId: FARMER_B, billNumber: `B-00${i}` }),
    FARMER_B,
    imgPath
  );
  simulatedStorage.set(imgPath, `bytes-b-${i}`);
  simulatedDb.push(makeRemoteRow({ ...payload, id, user_id: FARMER_B, receipt_image_path: imgPath }));
}

assertEqual(selectAs(FARMER_A).length, 5, 'Farmer A sees strictly 5 records');
assertEqual(selectAs(FARMER_B).length, 3, 'Farmer B sees strictly 3 records');
const farmerBFirstImage = selectAs(FARMER_B)[0].receipt_image_path!;
assertEqual(readStorageAs(FARMER_A, farmerBFirstImage), null, 'Farmer A blocked from Farmer B image');
assertEqual(
  readStorageAs(FARMER_B, farmerBFirstImage),
  'bytes-b-1',
  'Farmer B reads own image'
);

console.log('ALL_SUPABASE_SECURITY_AND_SYNC_TESTS_PASSED');
