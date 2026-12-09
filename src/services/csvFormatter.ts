import type { MilkBillRecord } from '@/types/dairy';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildMilkRecordsCsv(records: MilkBillRecord[]): string {
  const headers = [
    'Farmer ID',
    'Farmer Name',
    'Date',
    'Session',
    'Bill Number',
    'Society Name',
    'Milk Type',
    'Quantity (L)',
    'Fat (%)',
    'SNF (%)',
    'Protein (%)',
    'Rate per Liter',
    'Amount',
    'Sync Status',
    'Record Type',
    'Notes',
  ];

  const rows = records.map((r) => [
    r.farmerCode,
    r.farmerName,
    r.collectionDate,
    r.shift,
    r.billNumber,
    r.societyName,
    r.milkType,
    r.quantityLiters.toFixed(2),
    r.fatPercent.toFixed(2),
    r.snfPercent.toFixed(2),
    r.proteinPercent !== null ? r.proteinPercent.toFixed(2) : '',
    r.ratePerLiter !== null ? r.ratePerLiter.toFixed(2) : '',
    r.totalAmount.toFixed(2),
    r.syncStatus,
    r.isDemo ? 'DEMO' : r.entrySource,
    r.notes,
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
