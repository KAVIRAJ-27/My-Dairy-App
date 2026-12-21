import { isValidUserReceiptPath } from '@/services/conflictResolver';
import type { MilkBillInput, MilkBillRecord, MilkShift, MilkType } from '@/types/dairy';
import type { Database, MilkSessionDB, MilkTypeDB } from '@/types/database';

type SupabaseMilkRow = Database['public']['Tables']['milk_records']['Row'];
type SupabaseMilkInsert = Database['public']['Tables']['milk_records']['Insert'];

export function toDbSession(shift: MilkShift): MilkSessionDB {
  return shift === 'Evening' ? 'evening' : 'morning';
}

export function fromDbSession(session: string): MilkShift {
  return session.toLowerCase() === 'evening' ? 'Evening' : 'Morning';
}

export function toDbMilkType(milkType: MilkType): MilkTypeDB {
  if (milkType === 'Cow') return 'cow';
  if (milkType === 'Mixed') return 'mixed';
  return 'buffalo';
}

export function fromDbMilkType(milkType: string): MilkType {
  const lower = milkType.toLowerCase();
  if (lower === 'cow') return 'Cow';
  if (lower === 'mixed') return 'Mixed';
  return 'Buffalo';
}

export function buildCanonicalReceiptPath(params: {
  userId: string;
  collectionDate: string;
  cloudId: string;
  billNumber: string;
  extension?: string;
}): string {
  const dateParts = params.collectionDate.split('-');
  const now = new Date();
  const year =
    dateParts[0] && /^\d{4}$/.test(dateParts[0])
      ? dateParts[0]
      : String(now.getFullYear());
  const month =
    dateParts[1] && /^\d{2}$/.test(dateParts[1])
      ? dateParts[1]
      : String(now.getMonth() + 1).padStart(2, '0');

  const safeBill = (params.billNumber.trim() || 'bill')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  const safeExt = (params.extension || 'jpg').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'jpg';

  return `${params.userId}/${year}/${month}/${params.cloudId}_${safeBill}.${safeExt}`;
}

export function mapRecordToSupabaseInsert(
  record: MilkBillRecord,
  authenticatedUserId: string,
  receiptImagePath: string | null,
  includeFarmerName = true
): SupabaseMilkInsert {
  if (record.isDemo) {
    throw new Error('Demo records cannot be uploaded to Supabase.');
  }
  if (!authenticatedUserId) {
    throw new Error('Authentication is required before uploading milk records.');
  }
  if (record.userId && record.userId !== authenticatedUserId) {
    throw new Error(
      'Security check failed: record belongs to a different farmer account.'
    );
  }
  if (
    receiptImagePath !== null &&
    !isValidUserReceiptPath(receiptImagePath, authenticatedUserId)
  ) {
    throw new Error(
      'Security check failed: receipt image path does not match authenticated farmer.'
    );
  }

  const cloudUuid = record.cloudId ?? record.id;

  const payload: SupabaseMilkInsert = {
    id: cloudUuid,
    user_id: authenticatedUserId,
    record_date: record.collectionDate,
    session: toDbSession(record.shift),
    milk_type: toDbMilkType(record.milkType),
    bill_number: record.billNumber || null,
    milk_quantity: record.quantityLiters,
    fat_percentage: record.fatPercent,
    snf_percentage: record.snfPercent,
    protein_percentage: record.proteinPercent,
    rate_per_litre: record.ratePerLiter,
    amount: record.totalAmount,
    society_name: record.societyName || null,
    farmer_code: record.farmerCode || null,
    receipt_image_path: receiptImagePath,
    notes: record.notes || null,
  };

  if (includeFarmerName) {
    payload.farmer_name = record.farmerName || null;
  }

  return payload;
}

export function mapSupabaseRowToLocalInput(
  row: SupabaseMilkRow,
  existingLocal?: MilkBillRecord | null
): MilkBillInput {
  return {
    id: existingLocal?.id ?? row.id,
    cloudId: row.id,
    userId: row.user_id,
    billNumber: row.bill_number ?? `CLOUD-${row.record_date}`,
    collectionDate: row.record_date,
    shift: fromDbSession(row.session),
    milkType: fromDbMilkType(row.milk_type),
    societyName: row.society_name ?? existingLocal?.societyName ?? '',
    farmerName: row.farmer_name ?? existingLocal?.farmerName ?? '',
    farmerCode: row.farmer_code ?? existingLocal?.farmerCode ?? '',
    quantityLiters: Number(row.milk_quantity),
    fatPercent: Number(row.fat_percentage),
    snfPercent: Number(row.snf_percentage),
    proteinPercent:
      row.protein_percentage !== null && row.protein_percentage !== undefined
        ? Number(row.protein_percentage)
        : null,
    ratePerLiter:
      row.rate_per_litre !== null && row.rate_per_litre !== undefined
        ? Number(row.rate_per_litre)
        : null,
    totalAmount: Number(row.amount),
    localImageUri: existingLocal?.localImageUri ?? null,
    receiptImagePath: row.receipt_image_path ?? existingLocal?.receiptImagePath ?? null,
    ocrRawText: existingLocal?.ocrRawText ?? null,
    syncStatus: 'synced',
    syncError: null,
    lastSyncedAt: row.updated_at,
    entrySource:
      existingLocal?.entrySource ??
      (row.receipt_image_path ? 'ocr_scan' : 'manual_draft'),
    isDemo: false,
    notes: row.notes ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
