import type { MilkBillRecord } from '../types/dairy';
import type { Database } from '../types/database';

type SupabaseMilkRow = Database['public']['Tables']['milk_records']['Row'];

export const SIGNED_URL_TTL_SECONDS = 900; // 15 minutes
export const MAX_STORAGE_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB cap (compressor targets <= 500 KB)

const CANONICAL_USER_RECEIPT_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\/\d{4}\/\d{2}\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i;

/**
 * Validates that a Storage object path belongs strictly to `userId` and matches
 * the canonical `<user-uuid>/<YYYY>/<MM>/<safe-file>.<ext>` pattern with no traversal.
 */
export function isValidUserReceiptPath(
  path: string | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!path || !userId) {
    return false;
  }
  const trimmedPath = path.trim();
  const trimmedUser = userId.trim();
  if (!trimmedPath || !trimmedUser) {
    return false;
  }
  if (trimmedPath.includes('..') || trimmedPath.includes('\\')) {
    return false;
  }
  if (!trimmedPath.startsWith(`${trimmedUser}/`)) {
    return false;
  }
  return CANONICAL_USER_RECEIPT_RE.test(trimmedPath);
}

/**
 * Detects expired/invalid Supabase Auth session errors so queued bills remain
 * `pending` for retry after re-authentication instead of failing permanently.
 */
export function isExpiredSessionError(messageOrCode: string | null | undefined): boolean {
  if (!messageOrCode) {
    return false;
  }
  const lower = messageOrCode.toLowerCase();
  return (
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('token is expired') ||
    lower.includes('session not found') ||
    lower.includes('pgrst301') ||
    lower.includes('refresh_token_not_found') ||
    lower.includes('not authenticated') ||
    lower.includes('sign in with google')
  );
}

/**
 * Parses ISO-8601 timestamps into epoch ms safely (`null` if invalid).
 * Handles UTC `Z`, timezone offsets (`+00:00`), and microsecond precision.
 */
export function parseIsoEpochMs(iso: string | null | undefined): number | null {
  if (!iso) {
    return null;
  }
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Returns `-1` if `a < b`, `0` if equal/uncomparable, `1` if `a > b`.
 */
export function compareIsoTimestamps(
  a: string | null | undefined,
  b: string | null | undefined
): -1 | 0 | 1 {
  const msA = parseIsoEpochMs(a);
  const msB = parseIsoEpochMs(b);
  if (msA === null && msB === null) return 0;
  if (msA === null) return -1;
  if (msB === null) return 1;
  if (msA < msB) return -1;
  if (msA > msB) return 1;
  return 0;
}

function isRealBillNumber(billNumber: string | null | undefined): boolean {
  const trimmed = (billNumber ?? '').trim();
  if (trimmed.length < 3) {
    return false;
  }
  return !trimmed.toUpperCase().startsWith('CLOUD-');
}

function normalizeDbMilkType(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'cow') return 'cow';
  if (lower === 'mixed') return 'mixed';
  return 'buffalo';
}

/**
 * Accurate duplicate detection when linking an unsynced local record to cloud.
 * Distinct printed bill numbers (e.g. B-101 vs B-102 with the same amount) are
 * NEVER collapsed into duplicates.
 */
export function isMatchingDuplicateBill(
  local: Pick<
    MilkBillRecord,
    'id' | 'cloudId' | 'billNumber' | 'collectionDate' | 'shift' | 'milkType' | 'quantityLiters' | 'totalAmount'
  >,
  remote: Pick<
    SupabaseMilkRow,
    'id' | 'bill_number' | 'record_date' | 'session' | 'milk_type' | 'milk_quantity' | 'amount'
  >
): boolean {
  const localCloudUuid = local.cloudId ?? local.id;
  if (remote.id === localCloudUuid) {
    return false;
  }
  const localSession = local.shift === 'Evening' ? 'evening' : 'morning';
  if (remote.record_date !== local.collectionDate || remote.session !== localSession) {
    return false;
  }

  const localHasBillNo = isRealBillNumber(local.billNumber);
  const remoteHasBillNo = isRealBillNumber(remote.bill_number);

  if (localHasBillNo && remoteHasBillNo) {
    return (
      local.billNumber.trim().toLowerCase() ===
      (remote.bill_number ?? '').trim().toLowerCase()
    );
  }

  // Fallback only when at least one side lacks a real printed bill number.
  const sameAmount = Math.abs(Number(remote.amount) - local.totalAmount) < 0.01;
  const sameQty = Math.abs(Number(remote.milk_quantity) - local.quantityLiters) < 0.01;
  const sameType =
    normalizeDbMilkType(remote.milk_type) === normalizeDbMilkType(local.milkType);
  return sameAmount && sameQty && sameType;
}

export type PushConflictDecision = 'push_local' | 'pull_remote_newer';

/**
 * Decides whether a pending local edit should overwrite cloud or yield to a
 * newer remote edit made on another device (prevents silent data loss).
 */
export function resolvePushConflict(params: {
  local: Pick<MilkBillRecord, 'updatedAt' | 'lastSyncedAt'>;
  remote: Pick<SupabaseMilkRow, 'updated_at'> | null;
}): PushConflictDecision {
  const { local, remote } = params;
  if (!remote) {
    return 'push_local';
  }

  if (local.lastSyncedAt) {
    // No remote change since our last sync -> safe fast-forward push.
    if (compareIsoTimestamps(remote.updated_at, local.lastSyncedAt) <= 0) {
      return 'push_local';
    }
    // Concurrent edit on both devices -> newer timestamp wins; never overwrite newer cloud data.
    return compareIsoTimestamps(remote.updated_at, local.updatedAt) > 0
      ? 'pull_remote_newer'
      : 'push_local';
  }

  // Record was never marked synced locally; yield if remote row is strictly newer.
  return compareIsoTimestamps(remote.updated_at, local.updatedAt) > 0
    ? 'pull_remote_newer'
    : 'push_local';
}

export type PullConflictDecision =
  | 'skip_pending_delete'
  | 'skip_local_unsynced'
  | 'insert_or_update_from_remote'
  | 'noop_up_to_date';

/**
 * Decides how to handle a pulled cloud row against local SQLite state.
 */
export function resolvePullConflict(params: {
  local: Pick<MilkBillRecord, 'syncStatus' | 'updatedAt' | 'receiptImagePath'> | null;
  remote: Pick<SupabaseMilkRow, 'updated_at' | 'receipt_image_path'>;
  isQueuedForDeletion: boolean;
}): PullConflictDecision {
  const { local, remote, isQueuedForDeletion } = params;

  if (isQueuedForDeletion) {
    return 'skip_pending_delete';
  }
  if (!local) {
    return 'insert_or_update_from_remote';
  }
  if (
    local.syncStatus === 'pending' ||
    local.syncStatus === 'syncing' ||
    local.syncStatus === 'failed'
  ) {
    return 'skip_local_unsynced';
  }

  const remoteNewer = compareIsoTimestamps(remote.updated_at, local.updatedAt) > 0;
  const imagePathChanged =
    (remote.receipt_image_path ?? null) !== (local.receiptImagePath ?? null);
  return remoteNewer || imagePathChanged
    ? 'insert_or_update_from_remote'
    : 'noop_up_to_date';
}
